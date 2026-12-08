export function saveWikiReadingPosition(
  history: History,
  hash: string,
  scrollTop: number,
) {
  history.replaceState(
    {
      ...history.state,
      wikiReadingPosition: { hash, scrollTop },
    },
    "",
  )
}

export function wikiReadingPosition(history: History, hash: string) {
  const saved = history.state?.wikiReadingPosition
  if (saved?.hash === hash && Number.isFinite(saved.scrollTop)) {
    return saved.scrollTop as number
  }
}
