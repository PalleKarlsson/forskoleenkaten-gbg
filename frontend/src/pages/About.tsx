import { GOATCOUNTER_CODE } from "../analytics.ts";
import { useTitle } from "../hooks/useTitle.ts";

const p = { color: "var(--text-2)", lineHeight: 1.6, margin: "0 0 12px" } as const;
const h2 = { fontSize: 18, margin: "28px 0 10px", paddingBottom: 6, borderBottom: "1px solid var(--border)" } as const;

export function About() {
  useTitle("Om");
  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "16px 16px 48px" }}>
      <h1 style={{ fontSize: 24, margin: "8px 0 16px" }}>Om Förskoleenkäten Göteborg</h1>

      <p style={p}>
        Den här sidan samlar resultaten från den årliga vårdnadshavarenkäten för förskolor i
        Göteborg, så att de går att jämföra över tid, mellan förskolor och på en karta.
        Sidan är ett fristående projekt och drivs inte av Göteborgs Stad.
      </p>

      <h2 style={h2}>Källa</h2>
      <p style={p}>
        Rapporterna publiceras av Göteborgs Stad på{" "}
        <a href="https://enkater.goteborg.se/" target="_blank" rel="noopener noreferrer">
          enkater.goteborg.se
        </a>{" "}
        (Göteborgsregionen / Institutet för kvalitetsindikatorer). Siffrorna har lästs ut
        automatiskt ur PDF- och Excel-rapporterna och kan därför innehålla fel. Varje förskolesida
        länkar till originalrapporten.
      </p>
      <p style={p}>
        Färgerna på kartan visar hur en förskola placerar sig jämfört med årets övriga förskolor
        (femtedelar efter genomsnittligt betyg), inte ett absolut betyg. De flesta förskolor får
        höga betyg, så även en förskola i den lägsta femtedelen kan ha övervägande nöjda
        vårdnadshavare.
      </p>
      <p style={p}>
        Enkäten har bytt skala flera gånger: 2007–2009 svarade vårdnadshavarna på en skala 1–10, 2015–2018 på
        1–7 och från 2020 på 1–5 (för 2010–2014 och 2019 finns inga förskoleresultat publicerade). Snittbetygen går därför
        inte att jämföra rakt av mellan de perioderna. Diagrammet <em>Placering över tid</em> på varje
        förskolesida visar i stället hur stor andel av årets förskolor som fick ett lägre snitt, vilket går att
        följa över alla år.
      </p>
      <p style={p}>
        Från 2025 redovisar staden uppskalade (viktade) resultat. Då räknas även tidigare år om på
        samma sätt, så jämförelsevärden för äldre år i en ny rapport kan skilja sig någon hundradel
        från vad som stod i den årets egen rapport.
      </p>

      <h2 style={h2}>Integritet</h2>
      {GOATCOUNTER_CODE ? (
        <>
          <p style={p}>
            Vi räknar antalet besök med{" "}
            <a href="https://www.goatcounter.com/" target="_blank" rel="noopener noreferrer">
              GoatCounter
            </a>
            , en öppen och integritetsvänlig besöksräknare. Den använder inga kakor och sparar
            ingenting på din enhet. IP-adresser sparas inte; för att uppskatta unika besök används
            en tillfällig, anonym kontrollsumma som kastas efter en kort tid.
          </p>
          <p style={p}>
            Det som sparas är vilken sida som visades, tidpunkt, varifrån besöket kom (hänvisande
            sida), webbläsartyp, skärmstorlek och land. Uppgifterna används enbart för att se hur
            många som använder sidan, delas inte med någon annan och används inte för reklam.
            Den rättsliga grunden är berättigat intresse (GDPR art. 6.1 f).
          </p>
        </>
      ) : (
        <p style={p}>Sidan använder inga kakor och samlar inte in några uppgifter om besökare.</p>
      )}
      <p style={p}>
        Adressökningen på kartan skickas till{" "}
        <a href="https://nominatim.openstreetmap.org/" target="_blank" rel="noopener noreferrer">
          OpenStreetMap Nominatim
        </a>{" "}
        och kartbilderna hämtas från OpenStreetMap. Din adress sparas inte av den här sidan.
      </p>

      <h2 style={h2}>Fel och synpunkter</h2>
      <p style={p}>
        Hittar du ett fel i datan?{" "}
        <a
          href="https://github.com/PalleKarlsson/forskoleenkaten-gbg/issues/new?template=data_error.md"
          target="_blank"
          rel="noopener noreferrer"
        >
          Rapportera det på GitHub
        </a>
        . Källkoden finns på{" "}
        <a href="https://github.com/PalleKarlsson/forskoleenkaten-gbg" target="_blank" rel="noopener noreferrer">
          github.com/PalleKarlsson/forskoleenkaten-gbg
        </a>
        .
      </p>
    </div>
  );
}
