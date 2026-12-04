import { requireCan } from "@/lib/auth/session";
import { PageHeader } from "@/components/private/ui";
import { SettingsHub } from "@/components/private/SettingsHub";
import { panelT } from "@/lib/private/panelLangServer";

export const metadata = { title: "Instellingen & beheer" };

/** Settings and management, kept apart from the daily work screens. */
export default async function SettingsHubPage() {
  const t = await panelT();
  await requireCan("agenda", "agenda.view");
  return (
    <>
      <PageHeader title={t("Instellingen & beheer")} subtitle={t("Openingstijden, prijzen, behandelingen, bedrijfsgegevens en instellingen. Dit verander je af en toe; je dagelijkse werk staat in het menu.")} />
      <SettingsHub />
    </>
  );
}
