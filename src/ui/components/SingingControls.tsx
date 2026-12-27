import { useEffect, useState } from "react";
import { engine } from "../../audio/AudioEngine.ts";
import { ARTIC_KEYS, ARTIC_SPECS, DEFAULT_SOURCE, type VoiceSource } from "../../wasm/engine.ts";
import { emptySinging, normalStructure, defaultRegister, SINGING_SOURCE, type RegisterTelemetry, type StructureRatios } from "../../wasm/singing.ts";
import { useSingingControls } from "../singingControls.ts";
import { useStore } from "../store.ts";
import { useSing, stopSinging } from "../singing.ts";
import { useLocale } from "../i18n.ts";
import { Encoder, EncoderPages, type EncoderPage } from "./Encoder.tsx";
import { VoiceProfiles } from "./VoiceProfiles.tsx";
import { PerformanceEditor } from "./PerformanceEditor.tsx";
import { BodyPad } from "./BodyPad.tsx";
import { PRESETS, presetOf } from "../body.ts";
import { useVoiceLibrary } from "../voiceLibrary.ts";
import { applySong, useSongAdjustments, songVibrato, activeSong } from "../songAdjustments.ts";
import { SongControls } from "./SongControls.tsx";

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
function useSingingSession(active:boolean) {
  useEffect(() => {
    if(!active)return;
    let base = { ...useStore.getState().source };
    let shapeKey = "";
    let currentBody = useStore.getState().body;
    let currentRate = engine.sampleRate;
    let currentContext = engine.ctx;
    const apply = () => {
      const person = useSingingControls.getState();
      const state = applySong({format:"chimera-voice",version:1,name:"Live",notes:"",body:useStore.getState().body,
        settings:{register:person.register,controls:person.controls,structure:person.structure,macros:{...base,...person.macros},vibratoDelay:person.vibratoDelay,vibratoFade:person.vibratoFade},vibrato:useSing.getState().vibrato},activeSong()).settings;
      engine.setSinging({ ...state.controls, enabled: true });
      if(useSing.getState().playing!=="performance"){
        engine.setRegister(state.register);
        engine.setSungVibrato(songVibrato(useSing.getState().vibrato));
      }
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
    const songChanged=useSongAdjustments.subscribe(apply);
    const performanceChanged=useSing.subscribe((next,previous)=>{if(next.playing!==previous.playing)apply();});
    const ready = engine.onReady(apply);
    const started = useStore.subscribe((next, previous) => {
      if (next.source !== previous.source) base = { ...next.source };
      if (next.started !== previous.started || next.body !== previous.body || next.source !== previous.source) apply();
    });
    apply();
    return () => {
      unsubscribe(); songChanged(); performanceChanged(); ready(); started();
      engine.setSinging(emptySinging());
      engine.setRegister(defaultRegister());
      if (shapeKey !== "1,1,1,1") engine.setSingingStructure(normalStructure());
      engine.setSource(base);
    };
  }, [active]);
}

export function SingingControlsPanel({area="song",newEntry=false}:{area?:"song"|"tone"|"habit";newEntry?:boolean}={}) {
  useSingingSession(area==="song");
  const zh = useLocale() === "zh-CN";
  const s = useSingingControls();
  const switching = useVoiceLibrary(v=>v.busy);
  const body = useStore(v=>v.body);
  const playing = useSing((state) => state.playing);
  const held = useStore((state) => state.heldNotes.length > 0);
  const starting = useStore((state) => state.starting);
  const vibrato = useSing((state) => state.vibrato);
  const tempo = useSing((state) => state.tempo);
  const key = useSing((state) => state.key);
  const [draft, setDraft] = useState<StructureRatios>(s.structure);
  useEffect(()=>setDraft(s.structure),[s.structure]);
  const [effective, setEffective] = useState<number[] | null>(null);
  const [registerState,setRegisterState]=useState<RegisterTelemetry | null>(null);
  const [tail,setTail]=useState(false);
  useEffect(() => {
    if(area==="song")return;
    const id = setInterval(() => {
      setEffective(engine.latest?.singing?.source ?? null);
      setRegisterState(engine.latest?.register??null);
      setTail((engine.latest?.t?.gate??0)>0.01);
    }, 150);
    return () => clearInterval(id);
  }, [area]);
  const busy = !!playing || held || starting || switching;
  const label = (cn: string, en: string) => zh ? cn : en;
  const physical=s.register.physical;
  const editRegister=(patch:Partial<typeof s.register>)=>s.edit({register:{...s.register,...patch}});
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
  const tonePages:EncoderPage[]=physical?[{...pages[0],encoders:[pages[0].encoders[2]]}]:[
    {...pages[0],encoders:pages[0].encoders.slice(1)}, {...pages[1],encoders:pages[1].encoders.slice(0,2)}];
  const habitPages:EncoderPage[]=[{name:label("气息与音准","Breath / pitch"),encoders:[pages[0].encoders[0],pages[1].encoders[2]]},pages[2],pages[3]];
  return <div className="singing-controls">
    {area==="song"&&<SongControls zh={zh} locked={busy||tail}/>}
    {area==="tone"&&<details className="singing-section singing-editor" open><summary>{label("编辑音色 · 身体 / 组织 / 声音质感", "Edit voice · body / tissue / tone")}</summary>
    <p>{label("音色保存基础身体、声道、组织和声音质感；演唱习惯通过左上角菜单独立编辑。", "Voices keep body, tract, tissue and tone. Edit singing habits separately from the top-left menu.")}</p>
    <VoiceProfiles zh={zh} locked={busy||tail} kind="tone" newEntry={newEntry}/>
    <details className="singing-section"><summary>{label("基础体型", "Base body")}</summary>
      <label>{label("体型", "Body")}<select aria-label={label("基础体型", "Base body")} disabled={busy||tail} value={presetOf(body)??"custom"} onChange={e=>useStore.getState().setBody(PRESETS[e.target.value as keyof typeof PRESETS])}>
        <option value="custom" disabled>{label("混合体型","Blended body")}</option><option value="male">{label("男性","Male")}</option><option value="female">{label("女性","Female")}</option><option value="child">{label("儿童","Child")}</option>
      </select></label><BodyPad disabled={busy||tail}/>
    </details>
    <details className="singing-section"><summary>{label("声带模型与组织", "Vocal-fold model and tissue")}</summary>
      <label className="register-model-label">{label("发声模型", "Source model")} <select aria-label={label("发声模型", "Source model")} disabled={busy||tail} value={physical?"physical":"parametric"} onChange={(event)=>editRegister({physical:event.target.value==="physical"})}>
        <option value="parametric">{label("原参数化模型", "Original parametric source")}</option>
        <option value="physical">{label("实验四质量声带", "Experimental four-mass folds")}</option>
      </select></label>
      {physical&&<>
        <p>{label("自激声带通过气压与组织运动发声。自动音准范围 130–650 Hz；下列是唱法取向，不是经人体数据认证的 M1/M2 分类。", "Pressure drives tissue motion. Automatic pitch range: 130–650 Hz. Styles are modelling intents, not clinically validated M1/M2 classifications.")}</p>
        <p>{label("覆盖层重量是现有组织模型的控制量，不是独立的真实厚度测量。重量与内收仅在习惯的唱法取向设为“自定义”时直接生效。", "Cover weight is a model control, not a direct thickness measurement. Weight and adduction apply directly only with a custom registration habit.")}</p>
        <div className="singing-parameter-grid">
          <fieldset disabled={s.register.style!==0}><Encoder slot={0} label={label("覆盖层重量", "Cover weight")} value={s.register.weight} min={0} max={1} onChange={(weight)=>editRegister({weight})} format={number()} /></fieldset>
          <fieldset disabled={s.register.style!==0}><Encoder slot={1} label={label("内收程度", "Adduction")} value={s.register.adduction} min={0} max={1} onChange={(adduction)=>editRegister({adduction})} format={number()} /></fieldset>
          <Encoder slot={2} label={label("组织阻尼", "Tissue damping")} value={s.register.damping} min={0.7} max={1.3} onChange={(damping)=>editRegister({damping})} format={number("×")} />
        </div>
        {registerState&&<div className="register-status" role="status">
          {label("目标 / 实测", "Target / measured")} {registerState.target.toFixed(1)} / {registerState.measured.toFixed(1)} Hz · {label("闭合比例", "Contact fraction")} {(registerState.contact*100).toFixed(0)}% · Q {registerState.tension.toFixed(2)}
          <p>{label("实际覆盖层重量 / 内收", "Effective cover weight / adduction")} {registerState.weight.toFixed(2)} / {registerState.adduction.toFixed(2)} · {label("组织参数是简化控制量，不是解剖测量。", "Tissue controls are model quantities, not anatomical measurements.")}</p>
          {registerState.outOfRange&&<p>{label("目标音高超出实验范围，物理模型已限制在 130–650 Hz。", "Requested pitch is outside the experimental range; the physical model is limited to 130–650 Hz.")}</p>}
          {registerState.fault&&<p role="alert">{label("物理模型已保护性静音。停止后切回原模型再重新启用。", "Physical source muted after a numerical fault. Stop, switch to the original source, then re-enable.")}</p>}
        </div>}
      </>}
      {(busy||tail)&&<p>{label("停止演唱并等待尾音结束后可切换模型。", "Stop and wait for the release before switching models.")}</p>}
    </details>
    <EncoderPages label={label("声音质感", "Voice tone")} pages={tonePages} />
    {!physical&&<details className="singing-section"><summary>{label("高级声门参数 · 自动 / 手动", "Advanced glottis · auto / manual")}</summary>
      <p>{label("手动值独立于宏观旋钮。开放比例是模型基础值，实际周期还受气压与闭合影响。未勾选时沿用原有映射。", "Manual overrides are independent of macro controls. Open quotient is a base value; pressure and closure also affect the effective cycle. Unchecked values use the original mapping.")}</p>
      <div className="singing-parameter-grid">{sourceSpecs.map(([cn, en, min, max, fallback, unit], index) => {
        const key = SINGING_SOURCE[index], value = s.controls.source[key];
        return <div key={key} className="singing-override">
          <label><input type="checkbox" checked={value != null} onChange={(event) => s.edit({ controls: { ...s.controls, source: { ...s.controls.source, [key]: event.target.checked ? Math.min(max, Math.max(min, effective?.[index] ?? fallback)) : null } } })} />{label("手动", "Manual")} · {label(cn, en)}</label>
          <fieldset disabled={value == null}><Encoder slot={index} label={label(cn, en)} value={value ?? fallback} min={min} max={max} onChange={(value) => s.edit({ controls: { ...s.controls, source: { ...s.controls.source, [key]: value } } })} format={(v) => value == null ? { value: label("自动", "Auto"), unit: "" } : number(unit, 3)(v)} /></fieldset>
        </div>;
      })}</div>
    </details>}
    <details className="singing-section"><summary>{label("器官偏移 · 保留歌词咬字", "Articulation offsets · preserve consonants")}</summary>
      <p>{label("偏移作用于规划后的目标位置。强辅音动作会抑制偏移；图中显示实际受约束的位置。", "Offsets modify planned targets. Strong consonant gestures suppress offsets; the diagram shows the constrained result.")}</p>
      <div className="singing-parameter-grid">{ARTIC_KEYS.map((key, i) => {
        const spec = ARTIC_SPECS[key], limit = (spec.max - spec.min) * 0.15;
        return <Encoder key={key} slot={i} label={label(organNames[i], key)} value={s.controls.offsets[key] ?? 0} min={-limit} max={limit} onChange={(value) => s.edit({ controls: { ...s.controls, offsets: { ...s.controls.offsets, [key]: value } } })} format={number(organUnits[i], 3)} />;
      })}</div>
    </details>
    <details className="singing-section"><summary>{label("身体结构 · 停播后应用", "Anatomy · apply while stopped")}</summary>
      <p>{label("相对当前体型的倍率，范围 85%–115%。这些是简化几何控制，不是声带组织的真实质量或厚度。", "Ratios relative to the current body, 85–115%. These are simplified geometry controls, not tissue mass or thickness.")}</p>
      <fieldset disabled={busy||tail}><div className="singing-parameter-grid">{[label("整体尺寸", "Overall size"), label("咽部比例", "Pharynx ratio"), label("舌体半径", "Tongue radius"), label("最大唇宽", "Maximum lip width")].map((name, i) => <Encoder key={i} slot={i} label={name} value={draft[i]} min={0.85} max={1.15} onChange={(value) => setDraft((previous) => previous.map((v, j) => j === i ? value : v) as StructureRatios)} format={(v) => ({ value: String(Math.round(v * 100)), unit: "%" })} />)}</div>
      <button type="button" className="chip" onClick={() => { if (!useSing.getState().playing && useStore.getState().heldNotes.length === 0 && (engine.latest?.t.gate??0)<=.01) { stopSinging(); s.edit({ structure: [...draft] as StructureRatios }); } }}>{label("应用结构", "Apply anatomy")}</button></fieldset>
      {(busy||tail) && <p role="status">{label("请先停止演唱或试听，松开所有琴键并等待尾音。", "Stop singing or preview, release keys and wait for the tail.")}</p>}
    </details>
    {!physical&&<details className="singing-section"><summary>{label("引擎实际声门参数", "Effective engine source parameters")}</summary>
      {effective ? <dl className="singing-diagnostics">{sourceSpecs.map(([cn, en, , , , unit], i) => <div key={en}><dt>{label(cn, en)}</dt><dd>{effective[i].toFixed(4)} {unit}</dd></div>)}</dl> : <p>{label("按住琴键发声后显示引擎实时读数。", "Hold a key to start audio and display live engine values.")}</p>}
    </details>}
    </details>}
    {area==="habit"&&<details className="singing-section singing-editor" open><summary>{label("编辑演唱习惯 · 颤音 / 起收音 / 唱法", "Edit singing habits · vibrato / phrasing / registration")}</summary>
      <p>{label("习惯提供默认表现，不改变身体与组织；编排中具体音符的唱法和颤音优先。周杰伦参考的推荐习惯沿用工程设置，尚未从录音拟合。", "Habits provide defaults without changing body or tissue. Per-note registration and vibrato override them. The Jay reference recommendation uses engineering settings, not fitted singing habits.")}</p>
      <VoiceProfiles zh={zh} locked={busy||tail} kind="habit" newEntry={newEntry}/>
      <EncoderPages label={label("习惯参数", "Habit controls")} pages={habitPages}/>
      {physical&&<details className="singing-section"><summary>{label("默认唱法与张力", "Default registration and tension")}</summary>
        <label>{label("唱法取向", "Registration intent")}<select aria-label={label("唱法取向", "Registration intent")} value={s.register.style} onChange={e=>editRegister({style:Number(e.target.value)})}>
          {[["自定义组织控制","Custom tissue controls"],["胸声取向","Chest-like"],["假声取向","Falsetto-like"],["头声取向","Head-like"],["混声协调取向","Coordinated blend"]].map(([cn,en],i)=><option value={i} key={i}>{label(cn,en)}</option>)}
        </select></label>
        <Encoder slot={0} label={label("唱法过渡时间", "Style transition")} value={s.register.transition} min={0.01} max={1} onChange={transition=>editRegister({transition})} format={number("s")}/>
        <label><input type="checkbox" checked={s.register.tension!==null} onChange={e=>editRegister({tension:e.target.checked?registerState?.tension??1:null})}/>{label("手动张力（关闭自动音准）", "Manual tension (disable pitch servo)")}</label>
        {s.register.tension!==null&&<Encoder slot={1} label={label("张力倍率", "Tension ratio")} value={s.register.tension} min={0.5} max={6} onChange={tension=>editRegister({tension})} format={number("×")}/>}
      </details>}
    <p className="singing-note">{label("颤音延迟与渐入在下一个音符或重新开始演唱时应用。原模型的高级声门覆盖仍保留，仅在原模型下生效。", "Vibrato delay and fade apply to the next note or restarted song. Advanced parametric overrides are retained and apply only to the original source.")}</p>
    </details>}
  </div>;
}
