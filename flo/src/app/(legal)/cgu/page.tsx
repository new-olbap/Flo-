import Link from "next/link";
export const metadata = { title: "Conditions d’utilisation — Homeco Maintenance" };
const A = ({ children }: { children: React.ReactNode }) => <mark>[À COMPLÉTER : {children}]</mark>;

export default function Cgu() {
  return (
    <>
      <h1>Conditions d’utilisation</h1>
      <p><A>texte à faire valider par un professionnel du droit</A></p>
      <h2>1. Objet</h2>
      <p>Ce site est l’outil de gestion de <strong>Homeco Maintenance</strong> : demandes des clients, planning des techniciens, suivi des équipements et de leurs échéances d’entretien, bons d’intervention, devis et factures. Ces conditions s’appliquent à l’équipe de Homeco Maintenance et aux clients qui utilisent les pages qui leur sont destinées (formulaire de demande, devis, rendez-vous et factures consultables par lien).</p>
      <h2>2. Comptes de l’équipe</h2>
      <p>Les comptes sont personnels et réservés aux personnes invitées par Homeco Maintenance. Chacun garde son mot de passe confidentiel ; aucun mot de passe n’est jamais demandé par e-mail ou par téléphone. Le responsable de l’entreprise gère les accès et retire ceux des personnes qui quittent l’entreprise.</p>
      <h2>3. Pages destinées aux clients</h2>
      <ul>
        <li><strong>Formulaire de demande</strong> : une demande n’est pas un rendez-vous ; Homeco Maintenance recontacte le client pour fixer la date.</li>
        <li><strong>Devis en ligne</strong> : signer un devis par le lien reçu vaut acceptation de ce devis (bon pour accord).</li>
        <li><strong>Bon d’intervention</strong> : la signature sur place atteste les travaux décrits sur le bon.</li>
        <li><strong>Liens personnels</strong> (devis, rendez-vous, facture) : ils sont secrets ; ne les transmettez pas à des tiers.</li>
      </ul>
      <h2>4. Données personnelles</h2>
      <p>Homeco Maintenance est responsable des données de ses clients ; l’éditeur du logiciel les héberge et les traite pour son compte uniquement (sous-traitant, article 28 du RGPD). Voir la <Link href="/confidentialite" className="underline">politique de confidentialité</Link>.</p>
      <h2>5. Disponibilité</h2>
      <p>Le service est fourni avec des moyens raisonnables de disponibilité et de sécurité, sans garantie d’absence d’interruption. Les conditions commerciales entre l’éditeur et Homeco Maintenance (prix, assistance, responsabilité, réversibilité des données) font l’objet d’un contrat séparé.</p>
      <h2>6. Droit applicable</h2>
      <p>Ces conditions sont soumises au droit français. <A>tribunal compétent entre professionnels</A>.</p>
    </>
  );
}
