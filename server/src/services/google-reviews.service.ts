/**
 * Live Google reviews for "Our happy customers", from the Google Places API (New).
 * Needs GOOGLE_PLACES_API_KEY and GOOGLE_PLACE_ID; without them the site shows
 * the reviews written in client/src/app/content.ts. Google returns up to 5 reviews.
 */
export interface GoogleReviews {
  enabled: boolean;
  rating: number | null;
  total: number;
  url: string;
  reviews: { name: string; photo: string; rating: number; text: string; when: string; profileUrl: string }[];
}

let cached: { value: GoogleReviews; expiresAt: number } | null = null;

export async function getGoogleReviews(): Promise<GoogleReviews> {
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  const placeId = process.env.GOOGLE_PLACE_ID?.trim();
  if (!key || !placeId) return { enabled: false, rating: null, total: 0, url: '', reviews: [] };
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'rating,userRatingCount,googleMapsUri,reviews', 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Google Places request failed with HTTP ${response.status}.`);
  const place = (await response.json()) as {
    rating?: number;
    userRatingCount?: number;
    googleMapsUri?: string;
    reviews?: { rating?: number; text?: { text?: string }; originalText?: { text?: string }; relativePublishTimeDescription?: string; authorAttribution?: { displayName?: string; uri?: string; photoUri?: string } }[];
  };
  const value: GoogleReviews = {
    enabled: true,
    rating: place.rating ?? null,
    total: place.userRatingCount ?? 0,
    url: place.googleMapsUri ?? '',
    reviews: (place.reviews ?? [])
      .map(r => ({
        name: r.authorAttribution?.displayName ?? 'Google user',
        photo: r.authorAttribution?.photoUri ?? '',
        rating: r.rating ?? 0,
        text: (r.text?.text ?? r.originalText?.text ?? '').trim(),
        when: r.relativePublishTimeDescription ?? '',
        profileUrl: r.authorAttribution?.uri ?? '',
      }))
      .filter(r => r.text),
  };
  // Reviews change slowly; refresh a few times a day to stay within the free quota.
  cached = { value, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
  return value;
}
