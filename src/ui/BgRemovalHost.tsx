import { useBgRemoval } from "../bgremove/store";
import ConfirmDialog from "./ConfirmDialog";

/** The one-time "download the AI model?" prompt before a model's first use
 *  (mounted once in the editor shell). */
export default function BgRemovalHost() {
  const consent = useBgRemoval((s) => s.consent);
  if (!consent) return null;
  const { model, resolve } = consent;
  return (
    <ConfirmDialog
      title="Download the background remover?"
      message={`Background removal runs on your device — your photos are never uploaded. It needs a one-time ${model.sizeMB} MB download (${model.label}); after that it works instantly, even offline.`}
      confirmLabel={`Download ${model.sizeMB} MB`}
      onConfirm={() => resolve(true)}
      onCancel={() => resolve(false)}
    />
  );
}
