"use client";

import { useEffect, useRef, useState } from "react";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

export default function ArtgroupTerritorialArt({ latitude, longitude, radiusMeters }) {
  const mapContainerRef = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!mapContainerRef.current) return undefined;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setError("The art group's map location is unavailable.");
      return undefined;
    }

    let active = true;
    let map;

    async function initializePreview() {
      try {
        const [leafletModule, countryModule] = await Promise.all([
          import("leaflet"),
          import("@geo-maps/countries-land-10km"),
        ]);
        if (!active) return;

        const leaflet = leafletModule.default;
        const center = [latitude, longitude];
        const angularRadius = radiusMeters / 6371000;
        const latitudeDelta = angularRadius * (180 / Math.PI);
        const reachesPole =
          angularRadius >= Math.PI / 2 - Math.abs((latitude * Math.PI) / 180);
        const longitudeDelta = reachesPole
          ? 180
          : (Math.asin(
              Math.min(
                1,
                Math.sin(angularRadius) / Math.cos((latitude * Math.PI) / 180),
              ),
            ) *
            180) /
            Math.PI;
        const normalizeLongitude = (value) => ((value + 180 + 360) % 360) - 180;
        const bounds = {
          north: Math.min(90, latitude + latitudeDelta),
          south: Math.max(-90, latitude - latitudeDelta),
          east: reachesPole ? 180 : normalizeLongitude(longitude + longitudeDelta),
          west: reachesPole ? -180 : normalizeLongitude(longitude - longitudeDelta),
        };
        const query = new URLSearchParams(
          Object.fromEntries(
            Object.entries(bounds).map(([key, value]) => [key, String(value)]),
          ),
        );
        const response = await authFetch(
          `${apiBaseUrl}/api/artscape/strokes?${query.toString()}`,
        );
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load your group's artwork.");
        }
        if (!active) return;

        map = leaflet.map(mapContainerRef.current, {
          attributionControl: false,
          boxZoom: false,
          doubleClickZoom: false,
          dragging: false,
          keyboard: false,
          scrollWheelZoom: false,
          touchZoom: false,
          zoomControl: false,
        }).setView(center, 8);
        leaflet
          .geoJSON(countryModule.default(), {
            interactive: false,
            style: {
              color: "#777",
              weight: 0.7,
              fillColor: "#fff",
              fillOpacity: 1,
            },
          })
          .addTo(map);
        const strokeLayer = leaflet.featureGroup().addTo(map);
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
        map.fitBounds(
          [
            [bounds.south, reachesPole ? -180 : longitude - longitudeDelta],
            [bounds.north, reachesPole ? 180 : longitude + longitudeDelta],
          ],
          {
            maxZoom: 8,
            padding: [12, 12],
          },
        );
      } catch (initializationError) {
        if (active) {
          setError(
            initializationError instanceof Error
              ? initializationError.message
              : "Unable to load the territorial map preview.",
          );
        }
      }
    }

    setError("");
    initializePreview();
    return () => {
      active = false;
      map?.remove();
    };
  }, [latitude, longitude, radiusMeters]);

  return (
    <div className="manage-artgroup-territorial-map-wrap">
      {error ? (
        <p className="manage-artgroup-territorial-error" role="alert">
          {error}
        </p>
      ) : (
        <div
          ref={mapContainerRef}
          className="manage-artgroup-territorial-map"
          role="img"
          aria-label="Map preview showing shared artwork in your art group's drawing space"
        />
      )}
    </div>
  );
}
