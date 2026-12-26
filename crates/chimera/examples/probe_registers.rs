use chimera::sources::body_cover::BodyCover;
fn main() {
    for weight in [0.0, 0.5, 1.0] {
        for adduction in [0.2, 0.5, 0.8] {
            for q in [1.0, 2.0, 3.6, 5.5] {
                let mut model = BodyCover::new(96000.0);
                model.q = q;
                model.weight = weight;
                model.adduction = adduction;
                let mut lo = f64::INFINITY;
                let mut hi = 0.0f64;
                let mut contact = 0;
                for i in 0..96000 {
                    let a = model.next(8000.0);
                    if i > 48000 {
                        lo = lo.min(a);
                        hi = hi.max(a);
                        if a < 1e-5 {
                            contact += 1;
                        }
                    }
                }
                println!(
                    "w={weight:.1} ad={adduction:.1} q={q:.2} f0={:.1} min={lo:.5} max={hi:.5} cq={:.3} fault={}",
                    model.measured_f0,
                    contact as f64 / 48000.0,
                    model.fault
                );
            }
        }
    }
}
