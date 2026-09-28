/*
 * The shell is fixed-position on desktop, so every view has to agree on where
 * the sidebar, header and player bar end. Keeping the offsets here stops a view
 * from drifting out of alignment when one of them changes.
 *
 * `SIDEBAR_WIDTH` is 16rem (w-64) at md and up; below md the sidebar is an
 * overlay drawer and the content spans the full width.
 */
export const CONTENT_AREA = 'md:left-64';
export const VIEWPORT = 'top-16 bottom-24';
export const SIDEBAR_WIDTH_CLASS = 'md:w-64';

/** Grid of track cards: 5 across on desktop, fewer as the viewport narrows. */
export const CARD_GRID = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4';

/**
 * Playlist header scales the 6rem title down before it would overflow. It must
 * wrap rather than use `truncate`: the scroll area's content is table-sized, so
 * a nowrap title forces the whole panel wider than the viewport on tablets.
 */
export const HERO_TITLE = 'text-3xl sm:text-4xl lg:text-6xl break-words';
