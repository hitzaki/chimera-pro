import { useEffect, useState } from "react";
import { engine } from "../../audio/AudioEngine.ts";
import { ARTIC_KEYS, ARTIC_SPECS, DEFAULT_SOURCE, type VoiceSource } from "../../wasm/engine.ts";
import { emptySinging, normalStructure, SINGING_SOURCE, type StructureRatios } from "../../wasm/singing.ts";
import { useSingingControls } from "../singingControls.ts";
import { useStore } from "../store.ts";
import { useSing, stopSinging } from "../singing.ts";
import { useLocale } from "../i18n.ts";
import { Encoder, EncoderPages, type EncoderPage } from "./Encoder.tsx";

const sourceSpecs = [
  ["开放比例", "Open quotient", 0.25, 0.98, 0.6, ""],
  ["开闭时序偏斜", "Pulse skew", 0.3, 0.9, 0.64, ""],
  ["闭合锐度", "Closing sharpness", 0, 1, 0.22, ""],
  ["声门外展面积", "Abduction area", 0, 0.08, 0.00225, "cm²"],
  ["后部漏气面积", "Posterior gap", 0, 0.06, 0.0125, "cm²"],
  ["声门振幅", "Glottal amplitude", 0.02, 0.3, 0.17, "cm²"],
  ["发声努力程度", "Vocal effort", 0, 1, 0.5, ""],
  ["周期抖动", "Jitter", 0, 0.04, 0.00455, ""],
  ["振幅抖动", "Shimmer", 0, 0.3, 0.042, ""],
  ["倍周期程度", "Period doubling", 0, 0.7, 0, ""],
] as const;
const organNames = ["下颌", "舌体前后", "舌体上下", "舌尖前后", "舌尖上下", "舌尖卷曲", "舌根", "嘴唇开度", "嘴唇前突", "唇宽", "唇齿接触", "软腭通路", "喉位", "喉口收窄", "假声带区域", "舌侧通道", "舌背凹陷"];
const organUnits = ["cm", "cm", "cm", "cm", "cm", "", "cm", "cm", "cm", "", "", "cm²", "cm", "", "", "", ""];

/** Scoped to the browser Sing panel. Leaving it removes every experimental control. */
function useSingingSession() {
  useEffect(() => {
    let base = { ...useStore.getState().source };
    let shapeKey = "";
    let currentBody = useStore.getState().body;
    let currentRate = engine.sampleRate;
    let currentContext = engine.ctx;
    const apply = () => {
      const state = useSingingControls.getState();
      engine.setSinging({ ...state.controls, enabled: true });
      engine.setSource({ ...base, ...state.macros });
      const body = useStore.getState().body;
      if (body !== currentBody || engine.sampleRate !== currentRate || engine.ctx !== currentContext) {
        shapeKey = ""; currentBody = body; currentRate = engine.sampleRate; currentContext = engine.ctx;
      }
      const key = state.structure.join(",");
      if (key !== shapeKey) {
        shapeKey = key;
        // The initial identity shape requires no rebuild, especially during audio startup.
        if (key !== "1,1,1,1" || engine.latest) engine.setSingingStructure(state.structure);
      }
    };
    const unsubscribe = useSingingControls.subscribe(apply);
    const ready = engine.onReady(apply);
    const started = useStore.subscribe((next, previous) => {
      if (next.source !== previous.source) base = { ...next.source };
      if (next.started !== previous.started || next.body !== previous.body || next.source !== previous.source) apply();
    });
    apply();
    return () => {
      unsubscribe(); ready(); started();
      engine.setSinging(emptySinging());
      if (shapeKey !== "1,1,1,1") engine.setSingingStructure(normalStructure());
      engine.setSource(base);
    };
  }, []);
}

export function SingingControlsPanel() {
  useSingingSession();
  const zh = useLocale() === "zh-CN";
  const s = useSingingControls();
  const playing = useSing((state) => state.playing);
  const held = useStore((state) => state.heldNotes.length > 0);
  const starting = useStore((state) => state.starting);
  const vibrato = useSing((state) => state.vibrato);
  const tempo = useSing((state) => state.tempo);
  const key = useSing((state) => state.key);
  const [draft, setDraft] = useState<StructureRatios>(s.structure);
  const [effective, setEffective] = useState<number[] | null>(null);
  useEffect(() => {
    const id = setInterval(() => setEffective(engine.latest?.singing?.source ?? null), 250);
    return () => clearInterval(id);
  }, []);
  const busy = !!playing || held || starting;
  const label = (cn: string, en: string) => zh ? cn : en;
  const number = (unit = "", digits = 2) => (v: number) => ({ value: v.toFixed(digits), unit });
  const macro = (key: keyof VoiceSource, cn: string, en: string, min: number, max: number, unit = "") => ({
    label: label(cn, en), value: Number(s.macros[key] ?? DEFAULT_SOURCE[key]), min, max,
    onChange: (value: number) => s.edit({ macros: { ...s.macros, [key]: value } }), format: number(unit),
  });
  const timing = (key: "attack" | "release" | "glide", cn: string, en: string, fallback: number, max: number) => ({
    label: label(cn, en), value: s.controls[key] ?? fallback, min: key === "glide" ? 0.03 : 0.01, max,
    onChange: (value: number) => s.edit({ controls: { ...s.controls, [key]: value } }), format: number("s", 3),
  });
  const pages: EncoderPage[] = [
    { name: label("声源", "Source"), encoders: [macro("pressure", "肺部气压", "Lung pressure", 2, 22, "cmH₂O"), macro("tension", "压紧程度", "Pressed", 0, 1), macro("breathiness", "气声程度", "Breathiness", 0, 1), macro("brightness", "明亮度", "Brightness", 0, 1)] },
    { name: label("音色", "Tone"), encoders: [macro("roughness", "粗糙度", "Roughness", 0, 1), macro("fry", "气泡音", "Vocal fry", 0, 1), macro("drift", "慢速音高漂移", "Pitch drift", 0, 30, "cents")] },
    { name: label("起收音", "Onset / release"), encoders: [timing("attack", "起音时间常数", "Attack time constant", 0.025, 0.5), timing("release", "收音时间常数", "Release time constant", 0.07, 0.8), { label: label("起音气声量", "Breathy onset"), value: s.controls.onsetBreath, min: 0, max: 1, onChange: (value) => s.edit({ controls: { ...s.controls, onsetBreath: value } }), format: number() }, timing("glide", "音符滑音时间", "Note glide", 0.03, 0.6)] },
    { name: label("颤音", "Vibrato"), encoders: [
      { label: label("颤音深度", "Vibrato depth"), value: vibrato, min: 0, max: 80, onChange: (value) => useSing.getState().setVibrato(value), format: number("cents", 0) },
      macro("vibratoRate", "颤音速率", "Vibrato rate", 3.5, 7.5, "Hz"),
      { label: label("颤音延迟", "Vibrato delay"), value: s.vibratoDelay ?? 0.22, min: 0, max: 1, onChange: (value) => s.edit({ vibratoDelay: value }), format: number("s") },
      { label: label("颤音渐入", "Vibrato fade-in"), value: s.vibratoFade ?? 0.3, min: 0.01, max: 1, onChange: (value) => s.edit({ vibratoFade: value }), format: number("s") },
    ] },
    { name: label("曲调", "Tune"), encoders: [
      { label: label("速度倍率", "Tempo multiplier"), value: tempo, min: 0.5, max: 1.5, onChange: (value) => useSing.getState().setTempo(value), format: number("×") },
      { label: label("移调", "Transpose"), value: key, min: -12, max: 12, step: 1, onChange: (value) => useSing.getState().setKey(Math.round(value)), format: number("semitones", 0) },
    ] },
  ];
  return <div className="singing-controls">
    <EncoderPages label={label("演唱控制", "Singing controls")} pages={pages} />
    <details className="singing-section"><summary>{label("高级声门参数 · 自动 / 手动", "Advanced glottis · auto / manual")}</summary>
      <p>{label("手动值独立于宏观旋钮。开放比例是模型基础值，实际周期还受气压与闭合影响。未勾选时沿用原有映射。", "Manual overrides are independent of macro controls. Open quotient is a base value; pressure and closure also affect the effective cycle. Unchecked values use the original mapping.")}</p>
      <div className="singing-parameter-grid">{sourceSpecs.map(([cn, en, min, max, fallback, unit], index) => {
        const key = SINGING_SOURCE[index], value = s.controls.source[key];
        return <div key={key} className="singing-override">
          <label><input type="checkbox" checked={value != null} onChange={(event) => s.edit({ controls: { ...s.controls, source: { ...s.controls.source, [key]: event.target.checked ? Math.min(max, Math.max(min, effective?.[index] ?? fallback)) : null } } })} />{label("手动", "Manual")} · {label(cn, en)}</label>
          <fieldset disabled={value == null}><Encoder slot={index} label={label(cn, en)} value={value ?? fallback} min={min} max={max} onChange={(value) => s.edit({ controls: { ...s.controls, source: { ...s.controls.source, [key]: value } } })} format={(v) => value == null ? { value: label("自动", "Auto"), unit: "" } : number(unit, 3)(v)} /></fieldset>
        </div>;
      })}</div>
    </details>
    <details className="singing-section"><summary>{label("器官偏移 · 保留歌词咬字", "Articulation offsets · preserve consonants")}</summary>
      <p>{label("偏移作用于规划后的目标位置。强辅音动作会抑制偏移；图中显示实际受约束的位置。", "Offsets modify planned targets. Strong consonant gestures suppress offsets; the diagram shows the constrained result.")}</p>
      <div className="singing-parameter-grid">{ARTIC_KEYS.map((key, i) => {
        const spec = ARTIC_SPECS[key], limit = (spec.max - spec.min) * 0.15;
        return <Encoder key={key} slot={i} label={label(organNames[i], key)} value={s.controls.offsets[key] ?? 0} min={-limit} max={limit} onChange={(value) => s.edit({ controls: { ...s.controls, offsets: { ...s.controls.offsets, [key]: value } } })} format={number(organUnits[i], 3)} />;
      })}</div>
    </details>
    <details className="singing-section"><summary>{label("身体结构 · 停播后应用", "Anatomy · apply while stopped")}</summary>
      <p>{label("相对当前体型的倍率，范围 85%–115%。这些是简化几何控制，不是声带组织的真实质量或厚度。", "Ratios relative to the current body, 85–115%. These are simplified geometry controls, not tissue mass or thickness.")}</p>
      <fieldset disabled={busy}><div className="singing-parameter-grid">{[label("整体尺寸", "Overall size"), label("咽部比例", "Pharynx ratio"), label("舌体半径", "Tongue radius"), label("最大唇宽", "Maximum lip width")].map((name, i) => <Encoder key={i} slot={i} label={name} value={draft[i]} min={0.85} max={1.15} onChange={(value) => setDraft((previous) => previous.map((v, j) => j === i ? value : v) as StructureRatios)} format={(v) => ({ value: String(Math.round(v * 100)), unit: "%" })} />)}</div>
      <button type="button" className="chip" onClick={() => { if (!useSing.getState().playing && useStore.getState().heldNotes.length === 0) { stopSinging(); s.edit({ structure: [...draft] as StructureRatios }); } }}>{label("应用结构", "Apply anatomy")}</button></fieldset>
      {busy && <p role="status">{label("请先停止演唱并松开所有琴键。", "Stop singing and release all keys first.")}</p>}
    </details>
    <details className="singing-section"><summary>{label("引擎实际声门参数", "Effective engine source parameters")}</summary>
      {effective ? <dl className="singing-diagnostics">{sourceSpecs.map(([cn, en, , , , unit], i) => <div key={en}><dt>{label(cn, en)}</dt><dd>{effective[i].toFixed(4)} {unit}</dd></div>)}</dl> : <p>{label("按住琴键发声后显示引擎实时读数。", "Hold a key to start audio and display live engine values.")}</p>}
    </details>
    <button type="button" className="chip" disabled={busy} onClick={() => { s.reset(); setDraft(normalStructure()); useSing.getState().setVibrato(35); useSing.getState().setTempo(1); useSing.getState().setKey(0); }}>{label("恢复演唱控制默认值", "Reset singing controls")}</button>
    <p className="singing-note">{label("颤音延迟与渐入在下一个音符或重新开始演唱时应用；其他声源参数实时生效。本阶段不提供真假声或混声物理模型。", "Vibrato delay and fade apply to the next note or restarted song. Other source controls update live. Physical register and mixed-voice models are not included yet.")}</p>
  </div>;
}
