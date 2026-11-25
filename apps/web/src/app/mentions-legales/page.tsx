import type { Metadata } from "next";
import { Prose } from "@/components/prose";

export const metadata: Metadata = { title: "Mentions légales" };

export default function Page() {
  return (
    <Prose title="Mentions légales">
      <h2>Éditeur</h2>
      <p>
        Ce site est édité par une personne physique publiant à titre non professionnel, qui a choisi
        de rester anonyme conformément à l'article 1-1, II de la loi n° 2004-575 du 21 juin 2004
        (LCEN). Ses coordonnées ont été communiquées à l'hébergeur.
      </p>
      <h2>Hébergeur</h2>
      <p>[À compléter : nom de l'hébergeur]</p>
      <p>[À compléter : adresse]</p>
      <p>[À compléter : téléphone]</p>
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
