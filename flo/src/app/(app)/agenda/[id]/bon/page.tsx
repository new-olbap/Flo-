import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Entete, SignatureBloc, type Org } from "@/components/Document";
import PrintButton from "@/components/PrintButton";
import { Notice } from "@/components/ui";
import { fmt } from "@/lib/dates";
import { isUuid } from "@/lib/form";
import { createClient, getSession } from "@/lib/supabase/server";
import type { AgendaRow } from "../../types";

export default async function Bon({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ info?: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const session = (await getSession())!;
  const sb = await createClient();
  const [{ data }, { data: bon }, { data: org }] = await Promise.all([
    sb.rpc("agenda", { p_id: id }),
    sb.from("interventions").select("report, signer_name, signature, signed_at").eq("appointment_id", id).maybeSingle(),
    sb.from("organizations").select("name, address, siret, trade").eq("id", session.organization!.id).single(),
  ]);
  const a = (data as AgendaRow[] | null)?.[0];
  if (!a || !bon || !org) notFound();

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/agenda/${id}`} className="inline-flex items-center gap-1 text-sm font-medium hover:underline"><ArrowLeft size={16} aria-hidden /> Retour au rendez-vous</Link>
        <PrintButton />
      </div>
      <div className="print:hidden"><Notice info={(await searchParams).info} /></div>
      <article className="mx-auto max-w-3xl space-y-6 border border-line bg-white p-6 text-black print:max-w-none print:border-0 print:p-0">
        <Entete org={org as Org} titre="Bon d’intervention" sousTitre={fmt(a.day, { day: "numeric", month: "long", year: "numeric" })} />
        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="font-semibold">Client</p>
            <p>{a.customer_name ?? "—"}</p>
            {a.customer_address && <p>{a.customer_address}</p>}
            {a.customer_phone && <p>{a.customer_phone}</p>}
          </div>
          <div>
            <p className="font-semibold">Intervention</p>
            <p>Le {fmt(a.day, { weekday: "long", day: "numeric", month: "long" })}, de {a.start_time} à {a.end_time}</p>
            {a.service_name && <p>{a.service_name}</p>}
            {a.staff_name && <p>Intervenant : {a.staff_name}</p>}
          </div>
        </div>
        <div className="text-sm">
          <p className="font-semibold">Travaux réalisés</p>
          <p className="whitespace-pre-line">{bon.report}</p>
        </div>
        <SignatureBloc mention="Le client atteste que l’intervention a été réalisée." nom={bon.signer_name} image={bon.signature} le={bon.signed_at} tz={session.organization!.timezone} />
      </article>
    </main>
  );
}
