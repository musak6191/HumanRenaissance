export const baseTerritoryRadiusMeters = 15000;
const radiusPerCompletionCreditMeters = 300;
const earthRadiusMeters = 6371000;

// This file contains the backend logic to perform the growth logic for
// art group territories based on their commission completion credits

export function distanceMeters(first, second) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDifference = radians(second.lat - first.lat);
  const longitudeDifference = radians(second.lng - first.lng);
  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(first.lat)) *
      Math.cos(radians(second.lat)) *
      Math.sin(longitudeDifference / 2) ** 2;
  const boundedA = Math.min(1, Math.max(0, a));
  return (
    earthRadiusMeters *
    2 *
    Math.atan2(Math.sqrt(boundedA), Math.sqrt(1 - boundedA))
  );
}

export function calculateTerritoryRadiusMeters(artGroup, otherArtGroups) {
  const desiredRadius =
    baseTerritoryRadiusMeters +
    artGroup.commissionCompletionCount * radiusPerCompletionCreditMeters;
  const center = { lat: artGroup.homeLatitude, lng: artGroup.homeLongitude };
  const maxRadiusBeforeOverlap = otherArtGroups.reduce((maximum, otherArtGroup) => {
    const otherRadius =
      baseTerritoryRadiusMeters +
      otherArtGroup.commissionCompletionCount * radiusPerCompletionCreditMeters;
    const otherCenter = {
      lat: otherArtGroup.homeLatitude,
      lng: otherArtGroup.homeLongitude,
    };
    return Math.min(maximum, distanceMeters(center, otherCenter) - otherRadius);
  }, Number.POSITIVE_INFINITY);

  return Math.min(
    desiredRadius,
    Math.max(baseTerritoryRadiusMeters, maxRadiusBeforeOverlap),
  );
}

export async function getArtGroupTerritoryRadiusMeters(database, artGroupId) {
  const artGroups = await database.artGroup.findMany({
    select: {
      id: true,
      homeLatitude: true,
      homeLongitude: true,
      _count: { select: { commissionCompletionCredits: true } },
    },
  });
  const toTerritory = ({ _count, ...artGroup }) => ({
    ...artGroup,
    commissionCompletionCount: _count.commissionCompletionCredits,
  });
  const currentArtGroup = artGroups.find(({ id }) => id === artGroupId);
  if (!currentArtGroup) {
    throw new Error(`Art group ${artGroupId} was not found while calculating its territory.`);
  }

  return calculateTerritoryRadiusMeters(
    toTerritory(currentArtGroup),
    artGroups
      .filter(({ id }) => id !== artGroupId)
      .map(toTerritory),
  );
}
