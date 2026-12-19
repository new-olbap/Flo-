export const metadata = { title: "Confidentialité — Homeco Maintenance" };
const A = ({ children }: { children: React.ReactNode }) => <mark>[À COMPLÉTER : {children}]</mark>;

export default function Confidentialite() {
  return (
    <>
      <h1>Politique de confidentialité</h1>
      <h2>Qui est responsable ?</h2>
      <ul>
        <li><strong>Vos données de client</strong> (demande, rendez-vous, équipements, devis, factures) : <strong>Homeco Maintenance</strong>, <A>raison sociale et adresse</A>, est responsable de traitement. Contact : <A>e-mail pour les questions sur les données</A>.</li>
        <li><strong>Le logiciel</strong> est fourni par son éditeur (voir les mentions légales), qui agit comme sous-traitant de Homeco Maintenance et n’utilise pas ces données pour son propre compte.</li>
      </ul>
      <h2>Données traitées</h2>
      <ul>
        <li>Clients : nom, prénom, téléphone, e-mail, adresse d’intervention, messages et demandes.</li>
        <li>Équipements suivis (type, marque, modèle, numéro de série, site) et dates d’entretien.</li>
        <li>Interventions : date, technicien, compte rendu, nom et signature de la personne qui signe le bon ; devis signés et factures.</li>
        <li>Équipe : prénom, e-mail, rôle, horaires de travail, absences et adresse de départ servant à proposer le technicien le plus proche.</li>
      </ul>
      <h2>Pourquoi ?</h2>
      <ul>
        <li>Traiter les demandes, planifier et réaliser les interventions, établir devis et factures (exécution du contrat ou mesures précontractuelles).</li>
        <li>Rappeler l’échéance de l’entretien d’un équipement suivi, par SMS et e-mail un mois avant (intérêt légitime ; il suffit de demander à Homeco Maintenance pour ne plus être rappelé).</li>
        <li>Conserver les factures (obligation légale).</li>
      </ul>
      <h2>Qui y a accès ?</h2>
      <p>L’équipe de Homeco Maintenance et les prestataires techniques strictement nécessaires :</p>
      <ul>
        <li><strong>Supabase</strong> (base de données, Irlande) et <strong>Vercel</strong> (hébergement, Europe) ;</li>
        <li><strong>Brevo</strong> (France), pour l’envoi des e-mails et SMS de rappel ;</li>
        <li>le service public de géocodage de l’<strong>IGN</strong> (France), qui reçoit l’adresse d’intervention seule, sans nom ni téléphone, pour la placer sur la carte ;</li>
        <li>si Homeco Maintenance connecte sa boîte mail, un service d’intelligence artificielle lit les e-mails reçus pour en extraire les demandes : <A>nom et pays du fournisseur retenu</A>.</li>
      </ul>
      <p>Supabase et Vercel étant des sociétés américaines, un accès depuis l’étranger reste possible pour leurs besoins techniques ; il est encadré par <A>clauses contractuelles types / Data Privacy Framework — à vérifier</A>.</p>
      <h2>Combien de temps ?</h2>
      <ul>
        <li>Clients et équipements : pendant la relation commerciale, puis 3 ans après le dernier contact.</li>
        <li>Bons d’intervention, devis signés et factures : 10 ans (obligation comptable), même si la fiche client est supprimée.</li>
        <li>Prospects sans suite : 3 ans au plus après le dernier contact.</li>
        <li><A>durée de conservation des sauvegardes</A></li>
      </ul>
      <h2>Cookies</h2>
      <p>Seuls les cookies nécessaires à la connexion de l’équipe sont utilisés. Aucun cookie publicitaire ni de mesure d’audience.</p>
      <h2>Vos droits</h2>
      <p>Vous pouvez accéder à vos données, les rectifier, les effacer, vous opposer aux rappels, demander leur limitation ou leur portabilité en écrivant à Homeco Maintenance (<A>e-mail</A>). Vous pouvez aussi saisir la CNIL (cnil.fr).</p>
      <h2>Sécurité</h2>
      <p>Connexion chiffrée (HTTPS), mots de passe chiffrés, accès réservé à l’équipe, données isolées et vérifiées par des tests automatiques.</p>
    </>
  );
}
