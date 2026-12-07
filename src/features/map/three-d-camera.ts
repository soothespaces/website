import { MapController, WebMercatorViewport } from "@deck.gl/core";
import { Timeline } from "@luma.gl/engine";
import type { Map as MapLibreMap } from "maplibre-gl";
import { EventManager, Pan, Pinch } from "mjolnir.js";

// The 3D view's camera controls are deck.gl's MapController (with its
// event library, mjolnir.js), not MapLibre's handlers:
//
//   left drag     pan, keeping the grabbed spot under the pointer
//   right drag    orbit around the spot pressed (rotationPivot "2d"):
//                 sideways turns, up tilts toward the horizon
//   pinch         zoom and turn
//
// MapLibre still owns the map: scroll zoom, clicks, markers and every
// layer. The controller reads the camera from it and writes each change
// back with jumpTo. Turned off, MapLibre's own pan and pinch come back.

export const THREE_D_MAX_PITCH = 70;

type ViewState = {
  longitude: number;
  latitude: number;
  zoom: number;
  bearing: number;
  pitch: number;
};

function viewStateOf(map: MapLibreMap): ViewState {
  const { lng, lat } = map.getCenter();
  return { longitude: lng, latitude: lat, zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
}

/** Hand the map's drag and touch controls to deck.gl. Returns the undo. */
export function attachDeckCamera(map: MapLibreMap): () => void {
  const element = map.getCanvasContainer();
  const tabindexBefore = element.getAttribute("tabindex");
  const outlineBefore = element.style.outline;
  const eventManager = new EventManager(element, {
    touchAction: "none",
    recognizers: [
      { recognizer: new Pinch({ event: "pinch" }) },
      { recognizer: new Pan({ event: "pan", threshold: 1 }), recognizeWith: ["pinch"] },
    ],
  });
  // mjolnir's key input makes the element focusable (tabIndex 0, no
  // outline) even with keys off, and doesn't undo it: an invisible tab stop.
  if (tabindexBefore == null) element.removeAttribute("tabindex");
  else element.setAttribute("tabindex", tabindexBefore);
  element.style.outline = outlineBefore;
  const timeline = new Timeline();
  let writing = false;
  const controller = new MapController({
    eventManager,
    timeline,
    makeViewport: (props: ConstructorParameters<typeof WebMercatorViewport>[0]) => new WebMercatorViewport(props),
    onViewStateChange: ({ viewState }: { viewState: ViewState }) => {
      writing = true;
      // eventData with an originalEvent: the map treats this as the user
      // moving it (MapExplorer's userMovedAt), as a MapLibre drag would be.
      map.jumpTo(
        {
          center: [viewState.longitude, viewState.latitude],
          zoom: viewState.zoom,
          bearing: viewState.bearing,
          pitch: viewState.pitch,
        },
        { originalEvent: true },
      );
      writing = false;
      sync();
    },
    onStateChange: () => {},
  } as unknown as ConstructorParameters<typeof MapController>[0]);

  function sync() {
    // The map's size: the canvas container itself has no height (its canvas
    // is positioned absolutely), and the controller ignores presses outside
    // width × height.
    const { clientWidth, clientHeight } = map.getContainer();
    controller.setProps({
      ...viewStateOf(map),
      // Where the view sits in the element: a Deck view sets these; without
      // them every pointer position is NaN.
      x: 0,
      y: 0,
      width: clientWidth,
      height: clientHeight,
      minZoom: map.getMinZoom(),
      maxZoom: map.getMaxZoom(),
      minPitch: 0,
      maxPitch: THREE_D_MAX_PITCH,
      // Left drag pans, right drag (or a modifier key) orbits.
      dragMode: "pan",
      dragPan: true,
      dragRotate: true,
      rotationPivot: "2d",
      touchZoom: true,
      touchRotate: true,
      // MapLibre keeps the scroll wheel, double click and keys.
      scrollZoom: false,
      doubleClickZoom: false,
      keyboard: false,
      inertia: 0,
    } as unknown as Parameters<typeof controller.setProps>[0]);
  }

  // Follow camera moves that don't come from the controller (eases, scroll).
  const onMove = () => {
    if (!writing) sync();
  };
  // A right drag shouldn't open the browser's menu.
  const noMenu = (event: Event) => event.preventDefault();

  map.dragPan.disable();
  map.dragRotate.disable();
  map.touchZoomRotate.disable();
  map.touchPitch.disable();
  // MapLibre keeps the keys: shift and the arrows turn and tilt.
  map.keyboard.enableRotation();
  map.setMaxPitch(THREE_D_MAX_PITCH);
  sync();
  map.on("move", onMove);
  map.on("resize", onMove);
  element.addEventListener("contextmenu", noMenu);

  return () => {
    element.removeEventListener("contextmenu", noMenu);
    map.off("move", onMove);
    map.off("resize", onMove);
    controller.finalize();
    eventManager.destroy();
    map.dragPan.enable();
    map.keyboard.disableRotation();
    map.touchZoomRotate.enable();
    map.touchZoomRotate.disableRotation();
  };
}
