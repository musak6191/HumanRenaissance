import express from "express";
import prisma from "../prisma.js";
import { requireAccountType } from "../middleware/accountType.js";
import { getRandomLandLocation } from "../modules/artgroup/artscape/artscapeLandCheck.js";
import { getArtGroupTerritoryRadiusMeters } from "../modules/artgroup/artscape/artscapeTerritorialGrow.js";
import { acceptMember, createArtgroup, createArtWar, declineMember, deleteArtgroup, getArtWar, getArtboard, getSelfArtgroup, getSpecificArtgroup, joinArtgroup, kickMember, leaveArtgroup, listArtgroups, listJoinableArtgroups, loadAdministration, updateArtboard, updateArtgroup, updatePermissionArtboard } from "../modules/artgroup/artgroup.service.js";

const router = express.Router();
const artistOnly = requireAccountType("artist");
const normalizeArtStyle = (artStyle) => artStyle.trim().toLowerCase();
const maxLogoLength = 2_000_000;
const maxArtboardLength = 2_000_000;
const validStringList = (values) =>
  values === undefined ||
  (Array.isArray(values) &&
    values.length <= 3 &&
    values.every((value) => typeof value === "string" && Boolean(value.trim())) &&
    new Set(values.map((value) => value.trim().toLowerCase())).size === values.length);
const validArtistIds = (artistIds) =>
  Array.isArray(artistIds) &&
  new Set(artistIds).size === artistIds.length &&
  artistIds.every((artistId) => typeof artistId === "string" && Boolean(artistId.trim()));
const validLogo = (logo) =>
  logo === undefined ||
  (typeof logo === "string" &&
    logo.length <= maxLogoLength &&
    /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(logo));
const validArtboard = (artboard) =>
  typeof artboard === "string" &&
  artboard.length <= maxArtboardLength &&
  /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(artboard);
const omitBoardFields = ({ artboard, membersCanEditBoard, ...artGroup }) => artGroup;
const validVisibility = (visibility) =>
  ["public", "private", "invitation"].includes(visibility);

const validArtGroupData = ({ artStyle, interests, artistIds, visibility, logo }) =>
  typeof artStyle === "string" &&
  Boolean(artStyle.trim()) &&
  validStringList(interests) &&
  validArtistIds(artistIds) &&
  validLogo(logo) &&
  validVisibility(visibility);
const findMissingArtistIds = async (artistIds) => {
  if (artistIds.length === 0) return [];

  const artists = await prisma.artist.findMany({
    where: { id: { in: artistIds } },
    select: { id: true },
  });
  const existingArtistIds = new Set(artists.map(({ id }) => id));
  return artistIds.filter((artistId) => !existingArtistIds.has(artistId));
};
const findArtistsInOtherArtGroups = async (artistIds, artGroupId) => {
  if (artistIds.length === 0) return [];

  const memberships = await prisma.artGroupArtist.findMany({
    where: {
      artistId: { in: artistIds },
      ...(artGroupId ? { artGroupId: { not: artGroupId } } : {}),
    },
    select: { artistId: true },
  });
  return memberships.map(({ artistId }) => artistId);
};
router.get("/artgroup", async (request, response) => {
  try {
    response.json(await listArtgroups(request.body, request.user.userId));
  } catch (error) {
    console.error("Failed to load art groups from the database.", error);
    response.status(500).json({ message: "Failed to load art groups." });
  }
});

router.get("/artgroup/joinable", artistOnly, async (request, response) => {
  try {
    response.json(await listJoinableArtgroups(request.query, request.user.userId));
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load joinable art groups from the database.", error);
    response.status(500).json({ message: "Failed to load art groups." });
  }
});

router.get("/artgroup/war", artistOnly, async (request, response) => {
  try {
    response.json(await getArtWar(request.body, request.user.userId));
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load Art-war status.", error);
    response.status(500).json({ message: "Failed to load Art-war." });
  }
});

router.post("/artgroup/war", artistOnly, async (request, response) => {
  try {
    const result = await createArtWar(request.body, request.user.userId);
    response.status(201).json(result);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to declare Art-war.", error);
    response.status(500).json({ message: "Failed to declare war." });
  }
});

router.get("/artgroup/mine", artistOnly, async (request, response) => {
  try {
    response.json(await getSelfArtgroup(request.body, request.user.userId));
  } catch (error) {
    console.error("Failed to load the artist's art group.", error);
    response.status(500).json({ message: "Failed to load your art group." });
  }
});

router.get("/artgroup/administration", artistOnly, async (request, response) => {
  try {
    response.json(await loadAdministration(request.body, request.user.userId));
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load art group administration.", error);
    response.status(500).json({ message: "Failed to load art group members." });
  }
});

router.get("/artgroup/:id/board", artistOnly, async (request, response) => {
  try {
    response.json(await getArtboard({ ...request.body, id: request.params.id }, request.user.userId));
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load the art group artboard.", error);
    response.status(500).json({ message: "Failed to load artboard." });
  }
});

router.put("/artgroup/:id/board", artistOnly, async (request, response) => {
  try {
    const updatedArtGroup = await updateArtboard({ ...request.body, id: request.params.id }, request.user.userId);
    response.json(updatedArtGroup);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to save the art group artboard.", error);
    response.status(500).json({ message: "Failed to save artboard." });
  }
});

router.patch("/artgroup/:id/board-permissions", artistOnly, async (request, response) => {
  try {
    const result = await updatePermissionArtboard(
      { ...request.body, id: request.params.id },
      request.user.userId,
    );
    response.json(result);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to update artboard permissions.", error);
    response.status(500).json({ message: "Failed to update artboard permissions." });
  }
});

router.post(
  "/artgroup/:id/requests/:artistId/accept",
  artistOnly,
  async (request, response) => {
    try {
      const result = await acceptMember({ ...request.body, id: request.params.id, artistId: request.params.artistId }, request.user.userId);
      response.json(result);
    } catch (error) {
      if (error.status) {
        response.status(error.status).json({ message: error.message });
        return;
      }
      console.error("Failed to accept the art group join request.", error);
      response.status(500).json({ message: "Failed to accept join request." });
    }
  },
);

router.delete(
  "/artgroup/:id/requests/:artistId",
  artistOnly,
  async (request, response) => {
    try {
      await declineMember({ ...request.body, id: request.params.id, artistId: request.params.artistId }, request.user.userId);
      response.status(204).send();
    } catch (error) {
      if (error.status) {
        response.status(error.status).json({ message: error.message });
        return;
      }
      console.error("Failed to decline the art group join request.", error);
      response.status(500).json({ message: "Failed to decline join request." });
    }
  },
);

router.delete(
  "/artgroup/:id/members/:artistId",
  artistOnly,
  async (request, response) => {
    try {
      await kickMember({ ...request.body, id: request.params.id, artistId: request.params.artistId }, request.user.userId);
      response.status(204).send();
    } catch (error) {
      if (error.status) {
        response.status(error.status).json({ message: error.message });
        return;
      }
      console.error("Failed to remove the art group member.", error);
      response.status(500).json({ message: "Failed to remove art group member." });
    }
  },
);

router.delete("/artgroup/:id/leave", artistOnly, async (request, response) => {
  try {
    await leaveArtgroup({ ...request.body, id: request.params.id }, request.user.userId);
    response.status(204).send();
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to leave the art group.", error);
    response.status(500).json({ message: "Failed to leave art group." });
  }
});

router.get("/artgroup/:id", artistOnly, async (request, response) => {
  try {
    response.json(await getSpecificArtgroup({ ...request.body, id: request.params.id }, request.user.userId));
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load the art group from the database.", error);
    response.status(500).json({ message: "Failed to load art group." });
  }
});

router.post("/artgroup/:id/join", artistOnly, async (request, response) => {
  try {
    const result = await joinArtgroup({ ...request.body, id: request.params.id }, request.user.userId);
    response.status(result.status).json(result.body);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to join the art group.", error);
    response.status(500).json({ message: "Failed to join art group." });
  }
});

router.post("/artgroup", artistOnly, async (request, response) => {
  try {
    const artGroup = await createArtgroup(request.body, request.user.userId);
    response.status(201).json(artGroup);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    if (error?.code === "P2002") {
      response.status(409).json({
        message: "The art group conflicts with an existing group or artist membership.",
      });
      return;
    }
    console.error("Failed to create the art group in the database.", error);
    response.status(500).json({ message: "Failed to create art group." });
  }
});

router.put("/artgroup/:id", artistOnly, async (request, response) => {
  try {
    const artGroup = await updateArtgroup({ ...request.body, id: request.params.id }, request.user.userId);
    response.json(artGroup);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    if (error?.code === "P2002") {
      response.status(409).json({
        message: "The art group conflicts with an existing group or artist membership.",
      });
      return;
    }
    console.error("Failed to update the art group in the database.", error);
    response.status(500).json({ message: "Failed to update art group." });
  }
});

router.delete("/artgroup/:id", artistOnly, async (request, response) => {
  try {
    await deleteArtgroup({ ...request.body, id: request.params.id }, request.user.userId);
    response.status(204).send();
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to delete the art group from the database.", error);
    response.status(500).json({ message: "Failed to delete art group." });
  }
});

export default router;
