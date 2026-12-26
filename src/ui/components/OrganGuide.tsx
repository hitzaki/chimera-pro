import { useLocale } from "../i18n.ts";

const organs = [
  ["#5be381", "舌体 / 舌尖", "Tongue body / tip", "拖动绿色舌体改变元音共鸣；拖动舌尖改变前部阻塞与辅音位置。", "Drag the green tongue body for vowel resonance; move the tip for front constrictions and consonants."],
  ["#ff5d40", "下颌", "Jaw", "上下拖动橙色控制点，调整张嘴程度。", "Drag the orange handle vertically to change jaw opening."],
  ["#ff73cf", "嘴唇", "Lips", "上下拖动改变开口，左右拖动改变前突；Shift + 左右拖动改变唇宽。", "Drag vertically for opening, horizontally for protrusion; Shift + horizontal drag changes width."],
  ["#eef6f8", "软腭", "Soft palate", "控制鼻腔通路。关闭时主要经嘴发声，打开后增加鼻腔参与。", "Controls the nasal port. Shut routes sound mainly through the mouth; opening adds nasal resonance."],
  ["#4fb6f2", "喉部", "Larynx", "上下拖动改变喉部高度和共鸣。音高请使用“音高”旋钮调整。", "Drag vertically to change larynx height and resonance. Use Pitch to change the fundamental frequency."],
];
export function OrganGuide() {
  const zh = useLocale() === "zh-CN";
  return <details className="organ-guide">
    <summary>{zh ? "器官操作指南" : "Organ guide"}<span>{zh ? "颜色 · 动作 · 声音变化" : "Colour · gesture · sound"}</span></summary>
    <div className="organ-guide-body">
      {organs.map(([color, name, english, chineseHelp, englishHelp]) => <div className="organ-guide-item" key={english}>
        <strong style={{ color }}>{zh ? name : english}</strong><p>{zh ? chineseHelp : englishHelp}</p>
      </div>)}
      <p className="guide-note">{zh ? "图中的 ɛ 等符号是估计的元音（国际音标），不是舌头坐标。F0 为基频，F1 / F2 / F3 为声道共振峰；cm 为长度，cm² 为面积。" : "Symbols such as ɛ show the estimated vowel (IPA), not tongue coordinates. F0 is the fundamental frequency; F1 / F2 / F3 are formants. cm measures length and cm² measures area."}</p>
    </div>
  </details>;
}
