/**
 * Name the page of a Camp's privacy notice on its Organisation's subdomain, as the browser sees it.
 * @param campSlug the Camp's slug
 */
export function privacyNoticePath(campSlug: string): string {
  return `/${campSlug}/osobni-udaje`;
}
