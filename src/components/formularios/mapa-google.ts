/**
 * Mapa de Google para marcar la entrada: calles y referencias como las conoce el cliente, con botón de satélite.
 * Se activa con NEXT_PUBLIC_GOOGLE_MAPS_API_KEY (clave restringida a los dominios de Tuval en Google Cloud).
 * Sin clave, MapaUbicacion usa el mapa gratuito de OpenStreetMap.
 */
export const CLAVE_GOOGLE = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

/* Tipos mínimos de lo que se usa de la API de Google Maps (sin agregar @types/google.maps). */
type LatLng = { lat: () => number; lng: () => number };
type Escucha = { remove: () => void };
type Marcador = { setPosition: (p: { lat: number; lng: number }) => void; getPosition: () => LatLng | null; addListener: (e: string, f: () => void) => Escucha; setMap: (m: unknown) => void };
type Mapa = { setCenter: (p: { lat: number; lng: number }) => void; setZoom: (z: number) => void; addListener: (e: string, f: (ev: { latLng: LatLng | null }) => void) => Escucha };
type ApiGoogle = {
  maps: {
    Map: new (el: HTMLElement, o: object) => Mapa;
    Marker: new (o: object) => Marcador;
    Size: new (w: number, h: number) => object;
    Point: new (x: number, y: number) => object;
    MapTypeControlStyle: { HORIZONTAL_BAR: number };
    ControlPosition: { TOP_LEFT: number; RIGHT_BOTTOM: number };
  };
};

let cargando: Promise<ApiGoogle> | null = null;

function cargarGoogle(): Promise<ApiGoogle> {
  const w = window as unknown as { google?: ApiGoogle; __tuvalMapa?: () => void };
  if (w.google?.maps) return Promise.resolve(w.google);
  cargando ??= new Promise<ApiGoogle>((ok, mal) => {
    w.__tuvalMapa = () => ok(w.google!);
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(CLAVE_GOOGLE)}&v=weekly&language=es&region=MX&loading=async&callback=__tuvalMapa`;
    s.async = true;
    s.onerror = () => { cargando = null; mal(new Error("No se pudo cargar Google Maps")); };
    document.head.appendChild(s);
  });
  return cargando;
}

/**
 * Estilo de marca para el mapa de Google: fondo piedra, calles blancas, textos en gris y sin negocios ni transporte,
 * para que lo único que resalte sea el pin de Tuval. (Solo aplica a la vista de mapa; satélite queda igual.)
 */
const ESTILO_TUVAL = [
  { elementType: "geometry", stylers: [{ color: "#f4f2ee" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#6e6e73" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }, { weight: 3 }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }, { color: "#e6eadf" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry.fill", stylers: [{ color: "#ffffff" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#e3e1dc" }] },
  { featureType: "road.arterial", elementType: "labels.text.fill", stylers: [{ color: "#1d1d1f" }] },
  { featureType: "road.highway", elementType: "geometry.fill", stylers: [{ color: "#ffffff" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#d5d2cb" }] },
  { featureType: "road.local", elementType: "labels.text.fill", stylers: [{ color: "#6e6e73" }] },
  { featureType: "administrative.neighborhood", elementType: "labels.text.fill", stylers: [{ color: "#0b2e5c" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#cfe6ef" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#6e6e73" }] },
];

/** Pin con el símbolo de Tuval (anillo abierto + punto cian), apoyado en la punta. */
const PIN = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="50" viewBox="0 0 40 50">
  <path d="M20 49c-1.2-6.5-16-17.5-16-29a16 16 0 0 1 32 0c0 11.5-14.8 22.5-16 29z" fill="#0b2e5c" stroke="#fff" stroke-width="2.5"/>
  <path d="M28.5 20a8.5 8.5 0 1 1-2.5-6" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/>
  <circle cx="26.6" cy="12.6" r="2.6" fill="#2bb3d9"/></svg>`)}`;

/** Crea el mapa en `el`. Devuelve `mover` (pone el pin y centra) y `quitar`. Llama `alMover` cuando el cliente marca o arrastra. */
export async function crearMapaGoogle(el: HTMLElement, inicio: [number, number], conPin: boolean, alMover: (p: [number, number]) => void) {
  const g = await cargarGoogle();
  const mapa = new g.maps.Map(el, {
    center: { lat: inicio[0], lng: inicio[1] },
    zoom: conPin ? 17 : 12,
    disableDefaultUI: true,
    zoomControl: true,
    zoomControlOptions: { position: g.maps.ControlPosition.RIGHT_BOTTOM },
    mapTypeControl: true,
    mapTypeControlOptions: { style: g.maps.MapTypeControlStyle.HORIZONTAL_BAR, position: g.maps.ControlPosition.TOP_LEFT, mapTypeIds: ["roadmap", "hybrid"] },
    clickableIcons: false,
    gestureHandling: "cooperative",
    styles: ESTILO_TUVAL,
  });
  const icon = { url: PIN, scaledSize: new g.maps.Size(40, 50), anchor: new g.maps.Point(20, 49) };
  let pin: Marcador | null = null;
  const escuchas: Escucha[] = [];
  const poner = (p: [number, number]) => {
    if (!pin) {
      pin = new g.maps.Marker({ map: mapa, position: { lat: p[0], lng: p[1] }, icon, draggable: true, title: "Entrada" });
      escuchas.push(pin.addListener("dragend", () => {
        const ll = pin?.getPosition();
        if (ll) alMover([ll.lat(), ll.lng()]);
      }));
    } else pin.setPosition({ lat: p[0], lng: p[1] });
  };
  if (conPin) poner(inicio);
  escuchas.push(mapa.addListener("click", (ev) => {
    if (!ev.latLng) return;
    const p: [number, number] = [ev.latLng.lat(), ev.latLng.lng()];
    poner(p);
    alMover(p);
  }));
  return {
    mover: (p: [number, number]) => { poner(p); mapa.setCenter({ lat: p[0], lng: p[1] }); mapa.setZoom(17); },
    quitar: () => { escuchas.forEach((e) => e.remove()); pin?.setMap(null); },
  };
}
