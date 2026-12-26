//! The audio-thread ABI allocates nothing once an engine exists: from idle into the first labelled
//! speech gestures, telemetry snapshots, the sequencer and pad hits, releases and parameter
//! changes; and, after a creature switch (which may allocate), the creature's rendering,
//! telemetry, params and calls. Driven through the same C ABI the worklet uses.
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};
use chimera_wasm::*;
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

struct Counting;
thread_local! {
    static ALLOCS: Cell<usize> = const { Cell::new(0) };
}
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        ALLOCS.with(|n| n.set(n.get() + 1));
        unsafe { System.alloc(l) }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        unsafe { System.dealloc(p, l) }
    }
    unsafe fn realloc(&self, p: *mut u8, l: Layout, n: usize) -> *mut u8 {
        ALLOCS.with(|c| c.set(c.get() + 1));
        unsafe { System.realloc(p, l, n) }
    }
}
#[global_allocator]
static A: Counting = Counting;
fn allocs() -> usize {
    ALLOCS.with(|n| n.get())
}

#[test]
fn physical_register_abi_is_allocation_free_and_rejects_busy_model_changes() {
    assert_eq!(chimera_register_version(), 1);
    let h = engine_new(48000.0);
    unsafe {
        engine_render(h, 128); // warm the existing airway buffers, as in the other ABI checks
        let before = allocs();
        std::slice::from_raw_parts_mut(engine_values(h), 32).fill(f64::NAN);
        engine_set_singing(h, 1);
        let values = std::slice::from_raw_parts_mut(engine_values(h), 32);
        values[..7].copy_from_slice(&[1.0, 1.0, 1.0, 0.75, 1.0, 0.08, f64::NAN]);
        assert_eq!(engine_set_register(h), 0);
        engine_set_gate(h, 1.0);
        for style in 1..=4 {
            let values = std::slice::from_raw_parts_mut(engine_values(h), 32);
            values[..7].copy_from_slice(&[1.0, style as f64, 1.0, 0.75, 1.0, 0.08, f64::NAN]);
            assert_eq!(engine_set_register(h), 0);
            for _ in 0..400 { engine_render(h, 128); }
            let values = std::slice::from_raw_parts(engine_register_values(h), 14);
            assert_eq!(values[0], 1.0);
            assert!(values[3] > 90.0 && values[3] < 140.0);
            assert_eq!(values[11], 0.0);
        }
        *engine_values(h) = 0.0;
        assert_eq!(engine_set_register(h), 1);
        assert_eq!(*engine_register_values(h), 1.0);
        engine_set_gate(h, 0.0);
        for _ in 0..400 { engine_render(h, 128); }
        *engine_values(h) = 0.0;
        assert_eq!(engine_set_register(h), 0);
        assert_eq!(*engine_register_values(h), 0.0);
        assert_eq!(allocs(), before);
        engine_free(h);
    }
}

#[test]
fn singing_controls_and_diagnostics_do_not_allocate() {
    let h = engine_new(48000.0);
    unsafe {
        engine_render(h, 128);
        let before = allocs();
        let values = std::slice::from_raw_parts_mut(engine_values(h), 32);
        values.fill(f64::NAN);
        values[0] = 0.8;
        values[10] = 0.05;
        values[27] = 0.1;
        values[29] = 0.2;
        engine_set_singing(h, 1);
        engine_set_gate(h, 1.0);
        for _ in 0..40 { engine_render(h, 128); engine_singing_values(h); }
        engine_set_singing(h, 0);
        assert_eq!(allocs(), before);
        engine_free(h);
    }
}

fn write_step(rec: &mut [u8], id: &str) {
    rec[0] = id.len() as u8;
    rec[1..1 + id.len()].copy_from_slice(id.as_bytes());
    rec[32..40].copy_from_slice(&f64::NAN.to_le_bytes());
    rec[40..48].copy_from_slice(&f64::NAN.to_le_bytes());
}

#[test]
fn the_audio_thread_abi_does_not_allocate() {
    let h = engine_new(48000.0);
    // planned off the audio thread
    let plan = plan_utterance(&tokenize_ipa("ˈhɛloʊ ˈwɝld ʃi sɛlz"), &PlanOptions { body: "male".into(), t0: 0.0, f0: Some(110.0), ..Default::default() });
    unsafe {
        let render = |blocks: usize| {
            for b in 0..blocks {
                engine_render(h, 128);
                if b % 6 == 0 {
                    engine_telemetry(h);
                    engine_beat_step(h);
                }
            }
        };
        render(40); // idle for a while: nothing labelled has been seen yet
        let before = allocs();
        let rec = std::slice::from_raw_parts_mut(engine_records(h), plan.gestures.len() * GESTURE_RECORD);
        for (i, g) in plan.gestures.iter().enumerate() {
            write_gesture(g, &mut rec[i * GESTURE_RECORD..(i + 1) * GESTURE_RECORD]);
        }
        engine_schedule(h, plan.gestures.len(), 0.03, 1);
        // what the worklet asks between a long plan's pieces, and the rest it counts past the room
        assert!(engine_score_room(h) > 0);
        engine_refuse(h, 1);
        render(400); // speech: labelled gestures in every telemetry snapshot
        let vals = std::slice::from_raw_parts_mut(engine_values(h), 32);
        vals.fill(f64::NAN);
        vals[0] = 0.8; // jaw
        engine_set_artic(h, 2);
        vals.fill(f64::NAN);
        vals[0] = 140.0; // f0
        engine_set_source(h);
        engine_set_gate(h, 1.0);
        let steps = std::slice::from_raw_parts_mut(engine_records(h), 4 * STEP_RECORD);
        for (i, id) in ["B", "t", "Pf", "t"].iter().enumerate() {
            write_step(&mut steps[i * STEP_RECORD..(i + 1) * STEP_RECORD], id);
        }
        engine_set_beat(h, 1, 4, 120.0, 0.1, 1);
        render(300);
        write_step(&mut steps[..STEP_RECORD], "K");
        engine_beat_hit(h);
        engine_release(h, 7.0);
        render(100);
        engine_set_beat(h, 0, 0, f64::NAN, f64::NAN, 0);
        engine_stop_speech(h);
        render(50);
        assert_eq!(allocs() - before, 0, "the human voice's audio path allocated");

        // a creature switch allocates; what follows must not (every creature)
        for def in chimera::creatures::CREATURES.iter() {
            let req = format!(r#"{{"id":"{}","params":{{}}}}"#, def.id).into_bytes();
            assert_eq!(engine_set_creature(h, req.as_ptr(), req.len()), 0);
            let before = allocs();
            for b in 0..400 {
                engine_render(h, 128);
                if b % 6 == 0 {
                    assert!(!engine_creature_telemetry(h).is_null());
                }
                match b {
                    30 => engine_set_gate(h, 1.0),
                    50 => engine_play_call(h, 0, f64::NAN, f64::NAN),
                    150 => engine_creature_param(h, 0, def.params[0].default * 1.1),
                    200 => engine_play_call(h, def.calls.len() - 1, 1.2 * def.params[0].default, 0.8),
                    300 => engine_stop_call(h),
                    _ => {}
                }
            }
            assert_eq!(allocs() - before, 0, "{}: the creature's audio path allocated", def.id);
        }
        engine_free(h);
    }
}
