// While an agent films a scene, its place at the end of the row: a slate, until the scene is there.
import { useStore } from "../store";
import { useView } from "../timeline/view";

export function Coming() {
  const slot = useView((v) => v.slot), coming = useStore((s) => s.coming);
  if (!slot) return null;
  return <div className="slate coming" role="status" style={{ width: slot - 6 }}><span>{coming?.again ? `Recording ${coming.again} again` : (coming?.scenes ?? 1) > 1 ? `Recording ${coming!.scenes} scenes` : "Recording a scene"}</span></div>;
}
