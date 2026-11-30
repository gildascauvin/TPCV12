import ProgramsRedirect from "@/components/programs/ProgramsRedirect";
import { requestFromParams } from "@/lib/programSheet";

/* P4 (30/11/2026) : la bibliothèque s'ouvre dans la feuille du bandeau du Planning coach. */
export default function CoachProgrammesPage({ searchParams }: { searchParams?: { step?: string; focus?: string; modele?: string } }) {
  return <ProgramsRedirect req={requestFromParams(searchParams)} to="/coach/planning" />;
}
