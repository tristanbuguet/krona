/**
 * Remonté à chaque changement de page : la page arrive en glissant
 * légèrement du bas (animation CSS `page-enter`, dans globals.css).
 * En CSS plutôt qu'en Framer : elle part dès l'affichage du HTML,
 * sans attendre le chargement du JavaScript à l'ouverture de l'app.
 */
export default function PageTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
