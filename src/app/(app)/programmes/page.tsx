import ProgramsRedirect from "@/components/programs/ProgramsRedirect";
import { requestFromParams } from "@/lib/programSheet";

/* P4 (30/11/2026) : la bibliothèque s'ouvre dans la feuille du bandeau du Planning. */
export default function ProgrammesPage({ searchParams }: { searchParams?: { step?: string; focus?: string; modele?: string; objectif?: string; semaines?: string; modifier?: string } }) {
  return <ProgramsRedirect req={requestFromParams(searchParams)} to="/week" />;
}
