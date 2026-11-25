import type { Metadata } from "next";
import { Prose } from "@/components/prose";

export const metadata: Metadata = { title: "Politique de confidentialité" };

const TREATMENTS = [
  {
    name: "Compte et authentification",
    data: "Email, mot de passe (haché), sessions, adresse IP de la session",
    basis: "Contrat",
    retention:
      "Durée du compte. Comptes non vérifiés supprimés après 7 jours. Comptes inactifs supprimés après 3 ans, avec un email de préavis.",
    recipients:
      "Hébergeur du serveur ; Google et Discord si vous vous connectez par leur intermédiaire ; Pwned Passwords (seul un court préfixe d'empreinte du mot de passe est transmis)",
  },
  {
    name: "Emails transactionnels",
    data: "Email",
    basis: "Contrat",
    retention: "Le temps de l'envoi",
    recipients: "Resend (envoi des emails)",
  },
  {
    name: "Sécurité du service",
    data: "Journal d'événements de sécurité (adresse IP hachée, jamais en clair)",
    basis: "Intérêt légitime",
    retention: "90 jours",
    recipients: "Aucun",
  },
  {
    name: "Ordres d'achat et alertes",
    data: "Ordres, abonnements aux notifications push, email",
    basis: "Contrat",
    retention: "Durée du compte",
    recipients:
      "Resend ; services de notification push des navigateurs (Google, Mozilla, Microsoft, Apple)",
  },
  {
    name: "Profil PC",
    data: "Configuration matérielle que vous saisissez ou importez",
    basis: "Contrat",
    retention: "Durée du compte",
    recipients: "Aucun",
  },
  {
    name: "Sauvegardes",
    data: "Ensemble de la base de données",
    basis: "Intérêt légitime",
    retention: "30 jours ; une donnée supprimée disparaît des sauvegardes sous 30 jours",
    recipients: "Stockage de sauvegarde hors du serveur",
  },
];

export default function Page() {
  return (
    <Prose title="Politique de confidentialité">
      <p>
        RedMarket ne collecte que les données nécessaires au fonctionnement du service. Aucun cookie
        publicitaire ni traceur n'est utilisé ; le seul cookie est le cookie de session, strictement
        nécessaire à la connexion.
      </p>
      <h2>Traitements de données</h2>
      <ul>
        {TREATMENTS.map((item) => (
          <li key={item.name}>
            <strong>{item.name}</strong> : {item.data}. Base légale : {item.basis}. Durée :{" "}
            {item.retention}. Destinataires : {item.recipients}.
          </li>
        ))}
      </ul>
      <h2>Vos droits</h2>
      <p>
        Depuis la page « Mon compte », vous pouvez exporter toutes vos données au format JSON et
        supprimer votre compte. La suppression efface vos données personnelles ; les événements de
        sécurité sont conservés sans lien avec vous, puis purgés au bout de 90 jours.
      </p>
      <p>
        Vous disposez aussi d'un droit d'accès, de rectification, d'opposition et de limitation, et
        du droit d'introduire une réclamation auprès de la CNIL (cnil.fr).
      </p>
      <h2>Contact</h2>
      <p>Le contact du responsable de traitement figure dans les mentions légales.</p>
    </Prose>
  );
}
