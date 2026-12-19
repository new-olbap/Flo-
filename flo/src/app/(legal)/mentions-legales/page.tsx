export const metadata = { title: "Mentions légales — Homeco Maintenance" };
const A = ({ children }: { children: React.ReactNode }) => <mark>[À COMPLÉTER : {children}]</mark>;

export default function MentionsLegales() {
  return (
    <>
      <h1>Mentions légales</h1>
      <h2>Entreprise qui utilise ce service</h2>
      <p>Ce site est l’espace de gestion de <strong>Homeco Maintenance</strong> (entretien et SAV d’équipements), qui l’utilise pour recevoir les demandes de ses clients, planifier ses interventions, établir ses devis et ses factures.</p>
      <ul>
        <li>Raison sociale et forme : <A>raison sociale, forme juridique, capital</A></li>
        <li>Siège : <A>adresse</A></li>
        <li>SIRET : <A>numéro SIRET</A> · RCS : <A>ville et numéro</A> · TVA intracommunautaire : <A>numéro</A></li>
        <li>Contact : <A>téléphone et e-mail du service client</A></li>
        <li>Directeur de la publication : <A>nom du dirigeant</A></li>
      </ul>
      <h2>Éditeur du logiciel</h2>
      <p>Le logiciel est conçu, maintenu et mis à disposition de Homeco Maintenance par <strong>Alexandre Daniel Ducamp</strong>, entrepreneur individuel (micro-entreprise), <A>adresse</A>, SIRET <A>numéro SIRET</A>. Contact : <a href="mailto:ddmpalexandre@gmail.com" className="underline">ddmpalexandre@gmail.com</a>.</p>
      <h2>Hébergement</h2>
      <p>Site hébergé par <strong>Vercel Inc.</strong>, 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis, sur des serveurs situés en Europe. Données stockées par <strong>Supabase Inc.</strong> sur des serveurs situés en Irlande (Union européenne).</p>
      <h2>Propriété intellectuelle</h2>
      <p>Le logiciel et ses contenus sont protégés ; toute reproduction sans autorisation est interdite. Les données saisies (clients, équipements, interventions, devis, factures) appartiennent à Homeco Maintenance.</p>
    </>
  );
}
