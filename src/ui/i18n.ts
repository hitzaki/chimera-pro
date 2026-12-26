import { useSyncExternalStore, type ReactNode } from "react";

export type Locale = "zh-CN" | "en";
const STORAGE_KEY = "chimera-pro.ui-language";
const listeners = new Set<() => void>();
let locale: Locale = "zh-CN";
try { locale = localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "zh-CN"; } catch { /* storage may be disabled */ }

const zh: Record<string, string> = {
  "A voice grown from a simulated airway": "用气流与声道，探索声音",
  Mode: "模式", Play: "发声实验", Speak: "朗读", Sing: "演唱", Bestiary: "动物声场", Beatbox: "口技节奏",
  Volume: "音量", "Engine load": "引擎负载", Plugin: "音频插件", "Source code on GitHub": "在 GitHub 查看源码",
  Body: "体型", Male: "成年男性", Female: "成年女性", Child: "儿童",
  "Sound pressure": "声压", Airflow: "气流", Measurements: "测量", Labels: "标注", Grid: "网格",
  "Live vocal tract": "实时声道", "Live creature airway": "动物实时声道",
  Voice: "声源", Tone: "音色", Pitch: "音高", Mouth: "口型", Tongue: "舌部", Throat: "喉部",
  Breathe: "开始发声", Stop: "停止", Whisper: "耳语", "Starting…": "启动中…", "Recording…": "录制中…",
  Tube: "声道管", "Glottis to lips": "从声门到嘴唇", "Vocal folds": "声带", "Slowed 100×": "放慢 100 倍",
  "Make a sound to see them vibrate": "开始发声，观察声带振动", "Make a sound to see them": "开始发声，观察声带", Vibrate: "振动",
  "Speak something to see its gestures: which articulator moves, when, and how they overlap.": "开始朗读后，可在这里观察各器官何时运动，以及动作如何衔接。",
  "Start audio to see the sound": "开始发声后显示声谱", Now: "现在",
  Spectrum: "频谱", Vowels: "元音", Keys: "键盘", "Vocal tract": "声道",
  "Tongue body": "舌体", "Tongue tip": "舌尖", Jaw: "下颌", Lips: "嘴唇", "Soft palate": "软腭", Larynx: "喉部",
  Breath: "肺部气压", Pressed: "压紧程度", Vibrato: "颤音深度", Bright: "明亮度", Breathy: "气声程度",
  Rough: "粗糙度", Fry: "气泡音", Glide: "滑音时间", Rounding: "圆唇程度", "Lips open": "嘴唇开度",
  Protrude: "嘴唇前突", Root: "舌根位移", "Tip curl": "舌尖卷曲", Lateral: "舌侧通道",
  Twang: "喉口收窄", "False folds": "假声带收窄", Shut: "关闭", Closed: "闭合", Open: "打开", Sealed: "密闭", Round: "圆唇", Spread: "展唇",
  Glottis: "声门", Velum: "软腭", Teeth: "牙齿", Nose: "鼻腔", "Velum shut": "鼻腔通路关闭", "Velum open": "鼻腔通路打开",
  Area: "面积", Flow: "流量", Pressure: "气压", Length: "长度", Sound: "语音", Voiceless: "清音", Voiced: "浊音",
  Song: "歌声", Tune: "曲调", Rate: "速率", Ring: "歌唱共鸣", Tempo: "速度", Key: "移调", cents: "音分", semitones: "半音",
  Lyrics: "歌词", "Lyrics to sing": "待演唱的歌词", "Type the words to sing": "输入要演唱的歌词",
  "From the start": "从头开始", "No words: the keys sing “ah”.": "未输入歌词时，按键唱“啊”。",
  "No words: the notes say nothing.": "未输入文字，音符不会触发朗读。",
  Cancel: "取消", "Record video": "录制视频", Share: "分享", Save: "保存", "Ring on": "歌唱共鸣开启", "Ring off": "歌唱共鸣关闭",
  Text: "文字", "Text to speak": "待朗读的文字", "IPA to speak": "待朗读的国际音标", "Type something for the voice to say": "输入要朗读的文字（按所选发音语言输入）",
  "Type IPA, for example ˈhɛloʊ": "输入国际音标，例如 ˈhɛloʊ", "One line per note": "每个音符朗读一行",
  "Gestural score": "发音动作时间轴", Consonants: "辅音", "Between two vowels": "在两个元音之间试听", "Vowel around it": "前后衔接的元音",
  Language: "发音语言", Accent: "口音", English: "英语", Turkish: "土耳其语", Spanish: "西班牙语", Finnish: "芬兰语",
  "Text is IPA": "按国际音标输入", "What to say": "朗读内容", Front: "正面", "Air pressure": "气压",
  "Play beat": "播放节奏", Beat: "节奏", "Your beat": "自定义节奏", "With host": "跟随宿主", "Step sequencer": "步进音序器", Bass: "低音",
  "This device can't keep up, so the voice breaks up or goes silent. Plugging in, or closing other tabs, may help.": "设备暂时无法实时完成计算，声音可能断续或停止。接通电源或关闭其他标签页可能有帮助。",
  "Audio could not start:": "音频无法启动：", "Press again to retry.": "再次点击可重试。",
  "Body between male, female and child": "在成年男性、成年女性和儿童体型之间混合",
  "Sing sings these words to the tune, a line to each of its phrases. Each key sings the next syllable; hold a key while you press the next one to sing legato. A lone “-” between words holds a vowel over several notes; hyphens split a word your way (“ti-ger”).": "点击演唱，将每行歌词配入曲调。键盘每个音符演唱下一个音节，按住前一键再按下一键可连唱。单独的“-”延长前一个元音，单词内的连字符用于手动分音节。",
  "Syllables. Each note sings the marked one; choose another to start there.": "音节列表。每个音符演唱标记的音节，点击可更换起点。",
  "Lines. Each note says the marked one; choose another to start there.": "文字行列表。每个音符朗读标记的行，点击可更换起点。",
  "Keep the breath on and shape the sound with the controls": "持续供气，使用参数调整声音",
  "Sing it again and record the face into a video": "重新演唱并将声道画面录制成视频",
  "Vocal tract cross-section. Drag the tongue, tongue tip, jaw, lips, soft palate or larynx handles.": "声道剖面图。可拖动舌体、舌尖、下颌、嘴唇、软腭和喉部控制点。",
  "Vocal tract cross-section.": "声道剖面图。",
  "Area function of the simulated tube, lit by sound pressure": "声道各段截面积，亮度表示声压",
  "Vocal folds seen from above, replayed slowly, with the glottal area and flow": "俯视声带慢放，显示声门面积和气流",
  Neutro: "中性拉美口音", Rioplatense: "拉普拉塔口音", Castellano: "西班牙本土口音",
  Plosive: "塞音", Nasal: "鼻音", Trill: "颤音", Tap: "闪音", Fricative: "擦音", "Lateral fricative": "边擦音", Approximant: "近音", "Lat fric": "边擦音", Approx: "近音",
  "Lateral approximant": "边近音",
  Bilabial: "双唇", Labiodental: "唇齿", Dental: "齿间", Alveolar: "齿龈", Postalveolar: "龈后", Retroflex: "卷舌", Palatal: "硬腭", Velar: "软腭", Uvular: "小舌", Pharyngeal: "咽部", Glottal: "声门",
  Bilab: "双唇", Labdent: "唇齿", Alveol: "齿龈", Postalv: "龈后", Retrofl: "卷舌", Pharyn: "咽部",
  "Say it between two vowels": "在前后各加一个元音后试听", "Next example": "下一个示例", Example: "示例", Examples: "示例", Speed: "语速",
  Calls: "叫声", "Held voice": "持续发声", Specimens: "动物", Parameters: "参数", Spectrogram: "声谱图", "What the keys play": "键盘触发方式",
  "Breath out": "呼气", "Larynx piston": "喉部挤压", "Tongue suction": "舌部吸气", "Breath in": "吸气",
  Pattern: "节奏型", Pads: "打击垫", Sequencer: "步进音序器", Transport: "节奏控制", Swing: "摇摆程度", Hum: "哼鸣", "Hum voice": "哼鸣声源",
  Creatures: "动物", Controls: "控制参数", Airway: "气道", "Each tube unrolled": "各段气道展开图", "Click path": "咔嗒声通路", "Inside the nose": "鼻腔内部", "Beat as text": "文字节奏谱",
  Kick: "底鼓", Snare: "军鼓", "Hi-hat": "踩镲", "Closed hi-hat": "闭合踩镲", "Open hi-hat": "开放踩镲", Clap: "拍手", "Lip roll": "唇颤音",
  "Open hat": "开放踩镲", Rimshot: "鼓边击", "Inward snare": "吸气军鼓", "Tongue click": "舌咔嗒声", "Lip pop": "唇爆破音", Crash: "强音镲",
  "Mic FX": "近讲音效", Follow: "跟随宿主", "Boots and cats": "基础节奏", "Close-mic effect: the bass, presence and squash of a mic held to the lips": "模拟麦克风贴近嘴唇时的低频、临场感和压缩效果，不会开启麦克风。",
  Songbird: "鸣禽", Seal: "海豹", Alligator: "短吻鳄", Elephant: "大象", Cat: "猫", Dog: "狗", "Sperm whale": "抹香鲸", "Humpback whale": "座头鲸",
  "Interface language": "界面语言", "Organ guide": "器官操作指南", "Quick start": "操作提示",
};
const lookup = new Map(Object.entries(zh).map(([key, value]) => [key.toLowerCase(), value]));

/** Translate display strings only. Identifiers, user text, phonemes and engine values stay intact. */
export function translate(text: string, language: Locale = locale): string {
  if (language === "en") return text;
  const exact = lookup.get(text.toLowerCase());
  if (exact) return exact;
  if (/^tract /i.test(text)) return text.replace(/\btract /ig, "声道长度 ").replace(/\bmouth /ig, "嘴部面积 ").replace(/\blungs /ig, "肺部气压 ");
  for (const [prefix, replacement] of [["Tract ", "声道长度 "], ["Mouth ", "嘴部面积 "], ["Lungs ", "肺部气压 "], ["Voiced ", "浊音 "], ["Noise at ", "噪声位置 "], ["Next: ", "下一个："], ["Note ", "音符 "], ["Syllable ", "音节 "]] as const) {
    if (text.toLowerCase().startsWith(prefix.toLowerCase())) return replacement + text.slice(prefix.length);
  }
  if (/^velum open /i.test(text)) return text.replace(/^velum open /i, "鼻腔开口 ");
  if (/^open \d/i.test(text)) return text.replace(/^open /i, "开放占比 ");
  if (/^\d+ s ago$/i.test(text)) return text.replace(/s ago/i, "秒前");
  return text;
}
export const t = translate;
export function translateNode(node: ReactNode): ReactNode {
  if (typeof node === "string") {
    const value = node.trim();
    return value ? node.replace(value, t(value)) : node;
  }
  return Array.isArray(node) ? node.map(translateNode) : node;
}
export function getLocale(): Locale { return locale; }
export function setLocale(next: Locale): void {
  locale = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* switching still works without persistence */ }
  document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
}
export function useLocale(): Locale {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, getLocale, () => "zh-CN");
}
export function useT(): typeof translate { useLocale(); return translate; }

/** Short explanations shared by dial tooltips and the visible, keyboard-accessible help. */
export const parameterHelp: Record<string, [string, string]> = {
  Pitch: ["声带振动的基频。数值越高，听起来越高；与元音的共鸣位置不同。", "Vocal-fold fundamental frequency. Higher values raise pitch, independently of vowel resonance."],
  Breath: ["肺部提供的气压。增大通常会增强发声；它不是气声比例。", "Pressure supplied by the lungs. More pressure usually strengthens the voice; this is not breathiness."],
  Pressed: ["模型中的声源压紧控制，改变声门脉冲形状与音色。", "The model's source tension control changes the glottal pulse and voice quality."],
  Vibrato: ["音高周期性摆动的幅度，单位为音分；100 音分等于一个半音。", "Depth of periodic pitch variation, in cents. 100 cents equal one semitone."],
  Bright: ["调节声源的明亮程度，影响高频谐波。", "Adjusts source brightness and upper harmonics."],
  Breathy: ["调节声源中的气流噪声，越大越有漏气感；气声不等于假声。", "Adds airflow noise to the source. Breathiness is distinct from falsetto."],
  Rough: ["增加声源的不规则变化，让声音更粗糙。", "Adds irregular source variation for a rougher voice."],
  Fry: ["增加低频脉冲式的气泡音特征。", "Adds the low, pulsed quality of vocal fry."],
  Glide: ["切换音符时过渡到目标音高所需的时间，越大滑音越慢。", "Time to glide to a new note. Larger values make the transition slower."],
  Rounding: ["改变唇宽，数值越大嘴唇越圆。", "Changes lip width. Higher values make the lips rounder."],
  "Lips open": ["嘴唇之间的开口；闭合可阻断气流。", "Opening between the lips. Closure can block airflow."],
  Protrude: ["嘴唇向前伸出的程度，会改变声道出口和共振。", "Lip protrusion changes the tract outlet and resonance."],
  Jaw: ["下颌开度，改变口腔空间；不是音量旋钮。", "Jaw opening changes the oral cavity, rather than directly setting volume."],
  Root: ["舌根前后位移，改变咽部空间。", "Tongue-root displacement changes the pharyngeal space."],
  "Tip curl": ["控制舌尖卷曲，影响卷舌类发音。", "Controls tongue-tip curling for retroflex articulation."],
  Lateral: ["调节舌侧气流通道，影响边音特征。", "Adjusts side channels around the tongue for lateral sounds."],
  "Soft palate": ["控制通向鼻腔的开口面积。关闭表示切断鼻腔通路，不是关闭嘴巴。", "Controls the nasal port area. Shut means the nose is disconnected, not that the mouth is closed."],
  Larynx: ["上下移动喉部，改变声道长度与共鸣；不直接设置音高。", "Larynx height changes tract length and resonance, rather than directly setting pitch."],
  Twang: ["收窄声门上方的喉口，改变声音的集中感与明亮度。", "Narrows the epilarynx above the glottis, changing resonance and brightness."],
  "False folds": ["调节假声带区域收窄；假声带与假声是不同概念。", "Controls ventricular-fold constriction. False folds are distinct from falsetto."],
};
export function helpFor(key: string): string | undefined { return parameterHelp[key]?.[locale === "zh-CN" ? 0 : 1]; }
