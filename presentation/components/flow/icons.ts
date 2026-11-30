import {
  Archive, Binary, CircleStop, Code, Coins, Cpu, Database, FileText, Gavel, HardDrive, MessageSquareText,
  NotebookPen, Package, Puzzle, Repeat, Rocket, Save, Server, Sparkles, Target, Trophy, Upload, type LucideIcon,
} from "lucide-react";
import type { IconName } from "@/content/types";

export const ICONS: Record<IconName, LucideIcon> = {
  notebook: NotebookPen, records: Database, tokens: Binary, sdk: Code, gpu: Cpu, train: Sparkles,
  checkpoint: Archive, answer: MessageSquareText, score: Target, judge: Gavel, loop: Repeat, save: Save,
  cancel: CircleStop, billing: Coins, stage: HardDrive, pool: Server, job: Rocket, upload: Upload,
  packages: Package, adapter: Puzzle, report: FileText, result: Trophy,
};
