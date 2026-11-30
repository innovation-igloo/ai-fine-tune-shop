import { DesignPage } from "@/components/design-page";
import { cortexTraining } from "@/content/cortex-training";

export const metadata = { title: "Cortex Training | AI Fine-Tune Shop" };

export default function CortexTrainingPage() {
  return <DesignPage design={cortexTraining} eyebrow="Design 1 · Managed" tone="cortex" />;
}
