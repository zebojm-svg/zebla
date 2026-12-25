export type StoryPictogramName =
  | 'text'
  | 'game'
  | 'pictures'
  | 'play'
  | 'world'
  | 'person'
  | 'room'
  | 'chair'
  | 'sketch'
  | 'sound'
  | 'mimic'
  | 'translate'
  | 'dialog'
  | 'check'

const ICONS: Record<StoryPictogramName, { label: string; path: string }> = {
  check: {
    label: 'Abnahme',
    path: 'M5 12.5l4.5 4.5L19 7.5',
  },
  text: {
    label: 'Text',
    path: 'M5 6h14M5 12h10M5 18h12',
  },
  pictures: {
    label: 'Bilder',
    path: 'M4 7h10v10H4zM10 10h10v10H10z',
  },
  play: {
    label: 'Abspielen',
    path: 'M8 6l12 6-12 6z',
  },
  world: {
    label: 'Welt',
    path: 'M12 4a8 8 0 100 16 8 8 0 000-16zM4 12h16M12 4c2.5 2.5 2.5 13.5 0 16M12 4c-2.5 2.5-2.5 13.5 0 16',
  },
  person: {
    label: 'Figuren',
    path: 'M12 8a3.2 3.2 0 100-6.4A3.2 3.2 0 0012 8zM6 21v-1.4A6 6 0 0112 14a6 6 0 016 5.6V21',
  },
  room: {
    label: 'Räume',
    path: 'M3 21V9l9-6 9 6v12H3zM9 21v-8h6v8',
  },
  chair: {
    label: 'Möbel',
    path: 'M7 11h10v4H7zM8 15v6M16 15v6M7 11V6h3',
  },
  sketch: {
    label: 'Skizzen',
    path: 'M5 19l4-1 10-10-3-3L6 15l-1 4z',
  },
  sound: {
    label: 'Geräusch',
    path: 'M4 10v4h3l5 4V6L7 10H4zM16.5 8.5a4.5 4.5 0 010 7',
  },
  mimic: {
    label: 'Mimik',
    path: 'M12 20a8 8 0 100-16 8 8 0 000 16zM8.5 10h.01M15.5 10h.01M8.5 14.5c1.2 1.5 5.8 1.5 7 0',
  },
  game: {
    label: 'Üben',
    path: 'M7 9h10a4 4 0 014 4v1a3 3 0 01-5.5 1.6L14.5 14h-5l-1 1.6A3 3 0 013 14v-1a4 4 0 014-4zM8 11v3M6.5 12.5h3M15.5 12h.01M17.5 13.5h.01',
  },
  dialog: {
    label: 'Dialog',
    path: 'M4 5h11v8H8l-4 3V5zM15 9h5v8l-3-2h-6v-2',
  },
  translate: {
    label: 'Übersetzung',
    path: 'M4 6h9M8 6v2M6 18l4-10h1l4 10M7 14h6M15 8h5l-5 10h5',
  },
}

export function StoryPictogram({
  name,
  title,
}: {
  name: StoryPictogramName
  title?: string
}) {
  const icon = ICONS[name]
  return (
    <svg
      className="story-pictogram"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      aria-label={title ?? icon.label}
    >
      {title ? <title>{title}</title> : null}
      <path
        d={icon.path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
