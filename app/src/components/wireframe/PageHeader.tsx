/**
 * Titre de la page, sur téléphone seulement : les onglets y sont en bas d'écran, le titre
 * rappelle où l'on est. À partir de la tablette, l'onglet actif de la barre du haut suffit
 * (le titre reste lu par les lecteurs d'écran).
 */
export function PageHeader({ title }: { title: string }) {
  return (
    <h1 className="mb-4 font-serif text-[30px] font-semibold leading-[1.1] tracking-tight text-foreground md:sr-only">
      {title}
    </h1>
  );
}
