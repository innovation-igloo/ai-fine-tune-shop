import { DesignPage } from "@/components/design-page";
import { customTraining } from "@/content/custom-training";

export const metadata = { title: "Custom Training | AI Fine-Tune Shop" };

export default function CustomTrainingPage() {
  return <DesignPage design={customTraining} eyebrow="Design 2 · Your own code" tone="custom" />;
}
