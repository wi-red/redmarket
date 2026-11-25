import type { Metadata } from "next";
import { Prose } from "@/components/prose";

export const metadata: Metadata = { title: "Mentions légales" };

export default function Page() {
  return (
    <Prose title="Mentions légales">
      <h2>Éditeur</h2>
      <p>[À compléter : nom ou raison sociale, adresse, email de contact de l'éditeur]</p>
      <h2>Directeur de la publication</h2>
      <p>[À compléter]</p>
      <h2>Hébergement</h2>
      <p>[À compléter : nom, adresse et contact de l'hébergeur du serveur]</p>
      <h2>Prix et liens marchands</h2>
      <p>
        Les prix affichés proviennent de sites marchands tiers et sont donnés à titre indicatif ;
        seul le prix affiché sur le site du marchand fait foi. RedMarket peut percevoir une
        commission sur certains liens d'affiliation.
      </p>
      <h2>Données personnelles</h2>
      <p>
        Voir la <a href="/confidentialite">politique de confidentialité</a>.
      </p>
    </Prose>
  );
}
