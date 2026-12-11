import { m as motion } from "framer-motion";
import JimooCore from "./JimooCore";
import { brandText } from "../../ai/provider-settings";
import VariantStrip from "./VariantStrip";
import type { Variant } from "../../layout/variants";

/** Chat messages, Claude/ChatGPT style: Jimoo's replies are plain text beside
 *  its avatar; yours sit in a soft bubble on the right. Streaming caret. */
export function AiBubble({
  text,
  note,
  dropped,
  isMock,
  streaming,
  palette,
  isPreviewPalette,
  onApplyPalette,
  variants,
  studio,
}: {
  text?: string;
  note?: string;
  /** sanitizer-rejected ops — surfaced, never silent */
  dropped?: string[];
  isMock?: boolean;
  streaming?: boolean;
  palette?: string[];
  isPreviewPalette?: boolean;
  onApplyPalette?: (colors: string[]) => void;
  /** compose builds: free local alternatives */
  variants?: Variant[];
  /** designed by Jimoo Studio (a kit program) */
  studio?: boolean;
}) {
  return (
    <motion.div
      className="jm-msg ai"
      initial={{ y: 8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.18 }}
    >
      <JimooCore state={streaming ? "streaming" : "idle"} size={26} />
      <div className={`jm-bubble ai${isMock ? " mock" : ""}${streaming ? " streaming" : ""}`}>
        <div className="jm-who">Jimoo{studio && <span className="jm-studio-tag" title="Designed with Jimoo Studio (beta)">Studio</span>}</div>
        {isMock && <div className="jm-mock-tag">Offline reply</div>}
        {text && (
          <p>
            {text}
            {streaming && <span className="jm-caret" aria-hidden="true" />}
          </p>
        )}
        {!text && streaming && (
          <span className="jm-typing" aria-label="Jimoo is typing">
            <i />
            <i />
            <i />
          </span>
        )}
        {palette && palette.length > 0 && (
          <div className="jm-palcard">
            <span className="jm-palcard-tag">
              {isPreviewPalette ? "Palette preview" : "Palette"}
            </span>
            <div className="jm-swatches">
              {palette.map((c, idx) => (
                <span key={`${c}-${idx}`} className="jm-swatch" style={{ background: c }} title={c} />
              ))}
            </div>
            {onApplyPalette && !isPreviewPalette ? (
              <button className="jm-apply" onClick={() => onApplyPalette(palette)}>
                Apply palette
              </button>
            ) : (
              <span className="jm-palcard-note">Ask for a palette — live colors land here.</span>
            )}
            {note && <span className="jm-palcard-note">{brandText(note)}</span>}
          </div>
        )}
        {/* notes + rejections render even without a palette card — a reason
            for "nothing changed" must never be invisible */}
        {note && (!palette || palette.length === 0) && (
          <div className="jm-palcard-note">{brandText(note)}</div>
        )}
        {variants && variants.length > 0 && !streaming && <VariantStrip variants={variants} />}
        {dropped && dropped.length > 0 && (
          <div className="jm-palcard-note">Not applied: {dropped.join("; ")}</div>
        )}
      </div>
    </motion.div>
  );
}

export function UserBubble({ text, focus }: { text: string; focus?: string }) {
  return (
    <motion.div
      className="jm-msg user"
      initial={{ y: 8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.18 }}
    >
      {focus && <div className="jm-bubble-focus">Focused on {focus}</div>}
      <div className="jm-bubble user">{text}</div>
    </motion.div>
  );
}
