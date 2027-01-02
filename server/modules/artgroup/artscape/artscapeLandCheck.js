import countriesLand from "@geo-maps/countries-land-10km";

// This file contains the backend check whether
// a stroke is placed on land or not

const maximumLatitude = 80;
const maximumLatitudeSin = Math.sin((maximumLatitude * Math.PI) / 180);
const radiansToDegrees = 180 / Math.PI;

function getPolygons() {
  const map = countriesLand();
  return map.features.flatMap(({ geometry }) => {
    if (!geometry) return [];
    const polygons =
      geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.type === "MultiPolygon"
          ? geometry.coordinates
          : [];

    return polygons.map((rings) => {
      const outerRing = rings[0];
      let minLongitude = Infinity;
      let maxLongitude = -Infinity;
      let minLatitude = Infinity;
      let maxLatitude = -Infinity;
      for (const [longitude, latitude] of outerRing) {
        minLongitude = Math.min(minLongitude, longitude);
        maxLongitude = Math.max(maxLongitude, longitude);
        minLatitude = Math.min(minLatitude, latitude);
        maxLatitude = Math.max(maxLatitude, latitude);
      }
      return {
        rings,
        minLongitude,
        maxLongitude,
        minLatitude,
        maxLatitude,
      };
    });
  });
}

const landPolygons = getPolygons();

function isInsideRing(longitude, latitude, ring) {
  let inside = false;
  for (
    let index = 0, previousIndex = ring.length - 1;
    index < ring.length;
    previousIndex = index++
  ) {
    const [currentLongitude, currentLatitude] = ring[index];
    const [previousLongitude, previousLatitude] = ring[previousIndex];
    const intersects =
      (currentLatitude > latitude) !== (previousLatitude > latitude) &&
      longitude <
        ((previousLongitude - currentLongitude) * (latitude - currentLatitude)) /
          (previousLatitude - currentLatitude) +
          currentLongitude;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function isLandPoint({ lat, lng }) {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return false;
  }

  return landPolygons.some(
    ({ rings, minLongitude, maxLongitude, minLatitude, maxLatitude }) => {
      if (
        lng < minLongitude ||
        lng > maxLongitude ||
        lat < minLatitude ||
        lat > maxLatitude ||
        !isInsideRing(lng, lat, rings[0])
      ) {
        return false;
      }
      return !rings.slice(1).some((ring) => isInsideRing(lng, lat, ring));
    },
  );
}

export function getRandomLandLocation() {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const homeLatitude =
      Math.asin((Math.random() * 2 - 1) * maximumLatitudeSin) * radiansToDegrees;
    const homeLongitude = Math.random() * 360 - 180;
    if (isLandPoint({ lat: homeLatitude, lng: homeLongitude })) {
      return { homeLatitude, homeLongitude };
    }
  }

  throw new Error("Unable to find a land location for the art group.");
}
