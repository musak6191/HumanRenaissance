"use client";

import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

const majorCities = [
  ["Tokyo", 35.6762, 139.6503, true],
  ["Delhi", 28.6139, 77.209, true],
  ["Shanghai", 31.2304, 121.4737, true],
  ["Dhaka", 23.8103, 90.4125, true],
  ["Mumbai", 19.076, 72.8777, true],
  ["Beijing", 39.9042, 116.4074, true],
  ["Karachi", 24.8607, 67.0011, true],
  ["Cairo", 30.0444, 31.2357, true],
  ["Lagos", 6.5244, 3.3792, true],
  ["Istanbul", 41.0082, 28.9784, true],
  ["Sao Paulo", -23.5505, -46.6333, true],
  ["Mexico City", 19.4326, -99.1332, true],
  ["New York", 40.7128, -74.006, true],
  ["London", 51.5072, -0.1276, true],
  ["Paris", 48.8566, 2.3522, true],
  ["Moscow", 55.7558, 37.6173, true],
  ["Jakarta", -6.2088, 106.8456, true],
  ["Manila", 14.5995, 120.9842, true],
  ["Bangkok", 13.7563, 100.5018, true],
  ["Seoul", 37.5665, 126.978, true],
  ["Johannesburg", -26.2041, 28.0473, true],
  ["Buenos Aires", -34.6037, -58.3816, true],
  ["Sydney", -33.8688, 151.2093, true],
  ["Los Angeles", 34.0522, -118.2437, true],
  ["Singapore", 1.3521, 103.8198, true],
  ["Nairobi", -1.2921, 36.8219, true],
  ["Rio de Janeiro", -22.9068, -43.1729, false],
  ["Chicago", 41.8781, -87.6298, false],
  ["Toronto", 43.6532, -79.3832, false],
  ["Vancouver", 49.2827, -123.1207, false],
  ["Washington", 38.9072, -77.0369, false],
  ["San Francisco", 37.7749, -122.4194, false],
  ["Miami", 25.7617, -80.1918, false],
  ["Bogota", 4.711, -74.0721, false],
  ["Lima", -12.0464, -77.0428, false],
  ["Santiago", -33.4489, -70.6693, false],
  ["Cape Town", -33.9249, 18.4241, false],
  ["Casablanca", 33.5731, -7.5898, false],
  ["Accra", 5.6037, -0.187, false],
  ["Addis Ababa", 8.9806, 38.7578, false],
  ["Dubai", 25.2048, 55.2708, false],
  ["Riyadh", 24.7136, 46.6753, false],
  ["Tehran", 35.6892, 51.389, false],
  ["Lahore", 31.5204, 74.3587, false],
  ["Kathmandu", 27.7172, 85.324, false],
  ["Hanoi", 21.0285, 105.8542, false],
  ["Ho Chi Minh City", 10.8231, 106.6297, false],
  ["Hong Kong", 22.3193, 114.1694, false],
  ["Taipei", 25.033, 121.5654, false],
  ["Kuala Lumpur", 3.139, 101.6869, false],
  ["Melbourne", -37.8136, 144.9631, false],
  ["Auckland", -36.8509, 174.7645, false],
  ["Berlin", 52.52, 13.405, false],
  ["Hamburg", 53.5511, 9.9937, false],
  ["Munich", 48.1351, 11.582, false],
  ["Nuremberg", 49.4521, 11.0767, false],
  ["Erlangen", 49.5897, 11.0119, false],
  ["Frankfurt", 50.1109, 8.6821, false],
  ["Amsterdam", 52.3676, 4.9041, false],
  ["Brussels", 50.8503, 4.3517, false],
  ["Madrid", 40.4168, -3.7038, false],
  ["Rome", 41.9028, 12.4964, false],
  ["Vienna", 48.2082, 16.3738, false],
  ["Prague", 50.0755, 14.4378, false],
  ["Warsaw", 52.2297, 21.0122, false],
  ["Stockholm", 59.3293, 18.0686, false],
  ["Copenhagen", 55.6761, 12.5683, false],
  ["Athens", 37.9838, 23.7275, false],
];

function isWithinRadius(center, point, radiusMeters) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDifference = radians(point.lat - center.lat);
  const longitudeDifference = radians(point.lng - center.lng);
  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(center.lat)) *
      Math.cos(radians(point.lat)) *
      Math.sin(longitudeDifference / 2) ** 2;
  const boundedA = Math.min(1, Math.max(0, a));
  return (
    6371000 * 2 * Math.atan2(Math.sqrt(boundedA), Math.sqrt(1 - boundedA)) <= radiusMeters
  );
}

export default function Artscape({ navigation, onBack }) {
  const [location, setLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [drawMode, setDrawMode] = useState(false);
  const [color, setColor] = useState("#ff8800");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const drawAreaRef = useRef(null);
  const drawModeRef = useRef(false);
  const colorRef = useRef(color);
  colorRef.current = color;

  useEffect(() => {
    let active = true;

    async function loadLocation() {
      try {
        const response = await authFetch(`${apiBaseUrl}/api/artscape/location`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to find your art group's home area.");
        }
        if (active) {
          setLocation(result);
          setError("");
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to find your art group's home area.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadLocation();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    drawModeRef.current = drawMode;
    const map = mapRef.current;
    if (!map) return;
    if (drawMode) map.dragging.disable();
    else map.dragging.enable();
    map.getContainer().classList.toggle("artscape-map-drawing", drawMode);
    if (drawMode) drawAreaRef.current?.addTo(map);
    else if (drawAreaRef.current && map.hasLayer(drawAreaRef.current)) {
      map.removeLayer(drawAreaRef.current);
    }
  }, [drawMode]);

  useEffect(() => {
    if (!location || !mapContainerRef.current) return undefined;
    let active = true;
    let map;
    let socket;
    let leaflet;
    let cityLayer;
    let strokeLayer;
    let preview;
    let activeColor;
    let points = [];
    let isDrawing = false;
    let requestId = 0;
    let startDrawing;
    let continueDrawing;
    let finishDrawing;

    async function initializeMap() {
      try {
        const [leafletModule, countryModule] = await Promise.all([
          import("leaflet"),
          import("@geo-maps/countries-land-10km"),
        ]);
        leaflet = leafletModule.default;
        const countryData = countryModule.default();
        if (!active) return;

        map = leaflet
          .map(mapContainerRef.current, { worldCopyJump: true })
          .setView([location.center.lat, location.center.lng], 11);
        mapRef.current = map;
        leaflet
          .geoJSON(countryData, {
            interactive: false,
            style: {
              color: "#111",
              weight: 1,
              opacity: 1,
              fillColor: "#fff",
              fillOpacity: 1,
            },
          })
          .addTo(map);
        drawAreaRef.current = leaflet.circle(
          [location.center.lat, location.center.lng],
          {
            radius: location.radiusMeters,
            color: "#111",
            fillColor: "#111",
            fillOpacity: 0.08,
            weight: 1,
          },
        );
        if (drawModeRef.current) drawAreaRef.current.addTo(map);
        strokeLayer = leaflet.featureGroup().addTo(map);
        cityLayer = leaflet.layerGroup().addTo(map);

        function renderCityLabels() {
          cityLayer.clearLayers();
          const zoom = map.getZoom();
          const minimumGap = zoom < 3 ? 90 : zoom < 5 ? 60 : zoom < 7 ? 36 : 12;
          const labeledPoints = [];

          majorCities.forEach(([name, latitude, longitude, showOnWorldMap]) => {
            if (zoom < 4 && !showOnWorldMap) return;
            const point = [latitude, longitude];
            if (!map.getBounds().contains(point)) return;
            const pixel = map.latLngToContainerPoint(point);
            if (labeledPoints.some((otherPoint) => otherPoint.distanceTo(pixel) < minimumGap)) {
              return;
            }
            labeledPoints.push(pixel);
            leaflet
              .circleMarker(point, {
                radius: 2,
                color: "#111",
                weight: 1,
                fillColor: "#fff",
                fillOpacity: 1,
              })
              .bindTooltip(name, {
                permanent: true,
                direction: "right",
                offset: [4, 0],
                className: "artscape-city-label",
              })
              .addTo(cityLayer);
          });
        }

        async function loadStrokes() {
          const currentRequest = ++requestId;
          const bounds = map.getBounds();
          const query = new URLSearchParams({
            north: String(bounds.getNorth()),
            south: String(bounds.getSouth()),
            east: String(bounds.getEast()),
            west: String(bounds.getWest()),
          });
          try {
            const response = await authFetch(
              `${apiBaseUrl}/api/artscape/strokes?${query.toString()}`,
            );
            const result = await response.json();
            if (!response.ok) {
              throw new Error(result.message || "Unable to load shared artwork.");
            }
            if (!active || currentRequest !== requestId) return;
            strokeLayer.clearLayers();
            result.strokes.forEach((stroke) => {
              const positions = stroke.points.map(({ lat, lng }) => [lat, lng]);
              if (positions.length === 1) {
                leaflet
                  .circleMarker(positions[0], {
                    radius: 4,
                    color: stroke.color,
                    fillColor: stroke.color,
                    fillOpacity: 1,
                    weight: 1,
                  })
                  .addTo(strokeLayer);
              } else {
                leaflet
                  .polyline(positions, {
                    color: stroke.color,
                    weight: 4,
                    opacity: 0.9,
                    lineCap: "round",
                    lineJoin: "round",
                  })
                  .addTo(strokeLayer);
              }
            });
            setError("");
          } catch (requestError) {
            if (active && currentRequest === requestId) {
              setError(
                requestError instanceof Error
                  ? requestError.message
                  : "Unable to load shared artwork.",
              );
            }
          }
        }

        function pointFromEvent(event) {
          return map.mouseEventToLatLng(event);
        }

        finishDrawing = () => {
          if (!isDrawing) return;
          isDrawing = false;
          if (preview) {
            strokeLayer.removeLayer(preview);
            preview = null;
          }
          const finishedPoints = points;
          const finishedColor = activeColor;
          points = [];
          if (!finishedPoints.length) return;

          setNotice("Saving your stroke...");
          authFetch(`${apiBaseUrl}/api/artscape/strokes`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ points: finishedPoints, color: finishedColor }),
          })
            .then(async (response) => {
              const result = await response.json();
              if (!response.ok) {
                throw new Error(result.message || "Unable to save your stroke.");
              }
              setNotice("Your stroke is shared in your art group's space.");
              setError("");
              loadStrokes();
            })
            .catch((requestError) => {
              setNotice("");
              setError(
                requestError instanceof Error
                  ? requestError.message
                  : "Unable to save your stroke.",
              );
            });
        };

        startDrawing = (event) => {
          if (
            !drawModeRef.current ||
            event.button !== 0 ||
            event.target.closest("a, button")
          ) {
            return;
          }
          const point = pointFromEvent(event);
          if (!isWithinRadius(location.center, point, location.radiusMeters)) {
            setNotice(
              `Drawing is available inside the orange ${(location.radiusMeters / 1000).toFixed(1)} km circle.`,
            );
            return;
          }
          event.preventDefault();
          isDrawing = true;
          activeColor = colorRef.current;
          points = [point];
          preview = leaflet
            .polyline([[point.lat, point.lng]], {
              color: activeColor,
              weight: 4,
              opacity: 0.9,
              lineCap: "round",
              lineJoin: "round",
            })
            .addTo(strokeLayer);
        };

        continueDrawing = (event) => {
          if (!isDrawing) return;
          const point = pointFromEvent(event);
          if (!isWithinRadius(location.center, point, location.radiusMeters)) {
            setNotice(
              `The stroke ended at the edge of your ${(location.radiusMeters / 1000).toFixed(1)} km drawing area.`,
            );
            finishDrawing();
            return;
          }
          const lastPoint = points[points.length - 1];
          if (map.distance([lastPoint.lat, lastPoint.lng], [point.lat, point.lng]) < 3) {
            return;
          }
          points.push(point);
          preview.setLatLngs(points.map(({ lat, lng }) => [lat, lng]));
        };

        map.on("moveend", loadStrokes);
        map.on("moveend zoomend", renderCityLabels);
        renderCityLabels();
        map.getContainer().addEventListener("pointerdown", startDrawing);
        map.getContainer().addEventListener("pointermove", continueDrawing);
        window.addEventListener("pointerup", finishDrawing);
        window.addEventListener("pointercancel", finishDrawing);
        loadStrokes();
        socket = io(apiBaseUrl, { withCredentials: true });
        socket.on("artscape:stroke", loadStrokes);
      } catch (initializationError) {
        if (active) {
          setError(
            initializationError instanceof Error
              ? initializationError.message
              : "Unable to open the world map.",
          );
        }
      }
    }

    initializeMap();

    return () => {
      active = false;
      requestId += 1;
      socket?.disconnect();
      if (map) {
        map.off();
        map.getContainer().removeEventListener("pointerdown", startDrawing);
        map.getContainer().removeEventListener("pointermove", continueDrawing);
        window.removeEventListener("pointerup", finishDrawing);
        window.removeEventListener("pointercancel", finishDrawing);
        map.remove();
      }
      drawAreaRef.current = null;
      if (mapRef.current === map) mapRef.current = null;
    };
  }, [location]);

  function toggleDrawMode() {
    setDrawMode((current) => !current);
    setNotice("");
  }

  return (
    <main className="prompt-page artscape-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>
      <section className="artscape-content" aria-labelledby="artscape-title">
        <h1 className="artscape-title" id="artscape-title">
          Artscape
        </h1>
        {onBack && (
          <button className="artscape-back" type="button" onClick={onBack}>
            Back to art group
          </button>
        )}
        <p className="artscape-description">
          Explore your art group's drawing space and add your mark. Group members share every
          stroke; draw mode shows the group's territorial area. Stroke points must be on land.
        </p>
        <div className="artscape-toolbar">
          <button
            className={`artscape-draw-button${drawMode ? " is-active" : ""}`}
            type="button"
            onClick={toggleDrawMode}
            disabled={loading || !location}
          >
            {drawMode ? "Stop drawing" : "Draw"}
          </button>
          <label className="artscape-color-control">
            Stroke color
            <input
              type="color"
              value={color}
              onChange={(event) => setColor(event.target.value)}
              disabled={loading || !location}
            />
          </label>
          {location && (
            <span className="artscape-home-label">
              {location.artStyle}
            </span>
          )}
        </div>
        {loading && <p className="artscape-status">Finding your art group's home location...</p>}
        {!loading && !location && (
          <p className="artscape-error" role="alert">
            {error}
          </p>
        )}
        {location && (
          <div
            ref={mapContainerRef}
            className={`artscape-map${drawMode ? " artscape-map-drawing" : ""}`}
            aria-label={`Shared art group map. ${
              drawMode ? "The circle marks your drawing area." : "Enable drawing to show your area."
            }`}
          />
        )}
        {location && notice && (
          <p className="artscape-status" role="status">
            {notice}
          </p>
        )}
        {location && error && (
          <p className="artscape-error" role="alert">
            {error}
          </p>
        )}
        {location && (
          <p className="artscape-attribution">
            Country borders: Natural Earth. City labels are shown at a scale suited to the view.
          </p>
        )}
      </section>
    </main>
  );
}
