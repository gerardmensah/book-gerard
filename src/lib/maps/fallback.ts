import { haversineM, type LatLng } from "../fare";
import type { MapsProvider, NavRoute, Place, RouteResult } from "./types";

// Used when no Mapbox token is set (local demo and automated tests).
// Straight-line distance x a road factor, and a small list of London places.
// Good enough to demo the flow. NOT accurate enough to quote real fares.

const ROAD_FACTOR = 1.35;
const AVG_SPEED_MPS = 7.2; // about 16 mph, typical for London traffic

export const LONDON_PLACES: Place[] = [
  ["Heathrow Airport Terminal 5", "Heathrow Terminal 5, Hounslow TW6 2GA", 51.4723, -0.4885],
  ["Heathrow Airport Terminal 2", "Heathrow Terminal 2, Hounslow TW6 1EW", 51.4696, -0.4504],
  ["Gatwick Airport North Terminal", "Gatwick North Terminal, Horley RH6 0PJ", 51.1616, -0.1766],
  ["London City Airport", "Hartmann Rd, London E16 2PX", 51.5048, 0.0495],
  ["Stansted Airport", "Bassingbourn Rd, Stansted CM24 1QW", 51.886, 0.2389],
  ["Luton Airport", "Airport Way, Luton LU2 9LY", 51.8763, -0.3717],
  ["King's Cross Station", "Euston Rd, London N1 9AL", 51.5308, -0.1238],
  ["St Pancras International", "Euston Rd, London N1C 4QP", 51.5322, -0.126],
  ["Paddington Station", "Praed St, London W2 1HQ", 51.5154, -0.1755],
  ["Victoria Station", "Victoria St, London SW1E 5ND", 51.4952, -0.1441],
  ["Waterloo Station", "Waterloo Rd, London SE1 8SW", 51.5031, -0.1132],
  ["Liverpool Street Station", "Liverpool St, London EC2M 7PY", 51.5178, -0.0823],
  ["Euston Station", "Euston Rd, London NW1 2RT", 51.5282, -0.1337],
  ["London Bridge Station", "Station Approach Rd, London SE1 9SP", 51.5052, -0.0864],
  ["The Savoy", "Strand, London WC2R 0EZ", 51.5101, -0.1203],
  ["The Ritz London", "150 Piccadilly, London W1J 9BR", 51.5071, -0.1416],
  ["Claridge's", "Brook St, London W1K 4HR", 51.5126, -0.1476],
  ["The Shard", "32 London Bridge St, London SE1 9SG", 51.5045, -0.0865],
  ["Canary Wharf", "Canada Square, London E14 5AB", 51.5054, -0.0235],
  ["The O2", "Peninsula Square, London SE10 0DX", 51.503, 0.0032],
  ["Wembley Stadium", "London HA9 0WS", 51.556, -0.2795],
  ["Westfield London", "Ariel Way, London W12 7GF", 51.5074, -0.2212],
  ["Westfield Stratford City", "Montfichet Rd, London E20 1EJ", 51.5432, -0.0066],
  ["Oxford Circus", "Oxford St, London W1B 3AG", 51.5152, -0.1419],
  ["Trafalgar Square", "London WC2N 5DN", 51.508, -0.1281],
  ["Buckingham Palace", "London SW1A 1AA", 51.5014, -0.1419],
  ["Tower Bridge", "Tower Bridge Rd, London SE1 2UP", 51.5055, -0.0754],
  ["Covent Garden", "London WC2E 8RF", 51.5117, -0.124],
  ["Camden Market", "Camden Lock Pl, London NW1 8AF", 51.5414, -0.1456],
  ["Notting Hill Gate", "London W11 3JE", 51.5091, -0.1961],
  ["Shoreditch High Street", "London E1 6JE", 51.5234, -0.0755],
  ["Brixton Station", "Brixton Rd, London SW9 8HE", 51.4627, -0.1145],
  ["Clapham Junction", "St John's Hill, London SW11 2QP", 51.4642, -0.1703],
  ["Greenwich Market", "5B Greenwich Market, London SE10 9HZ", 51.4816, -0.0091],
  ["Hampstead Heath", "London NW3 1TH", 51.5608, -0.1632],
  ["Richmond Station", "The Quadrant, Richmond TW9 2NA", 51.4632, -0.3014],
  ["Wimbledon Station", "The Broadway, London SW19 7NL", 51.4214, -0.2064],
  ["Croydon East Station", "George St, Croydon CR0 1LF", 51.3753, -0.0927],
  ["Stratford Station", "Station St, London E15 1AZ", 51.5416, -0.0033],
  ["Harrods", "87-135 Brompton Rd, London SW1X 7XL", 51.4994, -0.1632],
].map(([label, address, lat, lng]) => ({ label, address, lat, lng }) as Place);

export const fallbackProvider: MapsProvider = {
  name: "fallback",
  async geocode(query: string, near?: LatLng): Promise<Place[]> {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const hits = LONDON_PLACES.filter((p) => {
      const hay = `${p.label} ${p.address}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    if (near) hits.sort((a, b) => haversineM(near, a) - haversineM(near, b));
    return hits.slice(0, 6);
  },
  async reverse(point: LatLng): Promise<Place | null> {
    const nearest = [...LONDON_PLACES].sort((a, b) => haversineM(point, a) - haversineM(point, b))[0];
    const close = nearest && haversineM(point, nearest) < 400;
    return {
      label: close ? nearest.label : "Pinned location",
      address: close ? nearest.address : `Near ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`,
      lat: point.lat,
      lng: point.lng,
    };
  },
  async route(points: LatLng[]): Promise<RouteResult> {
    let straight = 0;
    for (let i = 1; i < points.length; i++) straight += haversineM(points[i - 1], points[i]);
    const distanceM = Math.round(straight * ROAD_FACTOR);
    return {
      distanceM,
      durationS: Math.round(distanceM / AVG_SPEED_MPS),
      geometry: points.map((p) => [p.lng, p.lat]),
      provider: "fallback",
    };
  },
  async navigate(from: LatLng, to: LatLng): Promise<NavRoute> {
    const r = await this.route([from, to]);
    return {
      ...r,
      steps: [
        { instruction: "Head towards your destination", type: "depart", modifier: "", distanceM: r.distanceM, durationS: r.durationS, at: [from.lng, from.lat], road: "" },
        { instruction: "Arrive at your destination", type: "arrive", modifier: "", distanceM: 0, durationS: 0, at: [to.lng, to.lat], road: "" },
      ],
    };
  },
};
