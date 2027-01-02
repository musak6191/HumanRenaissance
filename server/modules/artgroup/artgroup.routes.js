import express from "express";
import { requireAccountType } from "../../middleware/accountType.js";
import { acceptMember, createArtgroup, createArtWar, declineMember, deleteArtgroup, getArtWar, getArtboard, getSelfArtgroup, getSpecificArtgroup, joinArtgroup, kickMember, leaveArtgroup, listArtgroups, listJoinableArtgroups, loadAdministration, updateArtboard, updateArtgroup, updatePermissionArtboard } from "./artgroup.service.js";

const router = express.Router();
const artistOnly = requireAccountType("artist");

router.get("/", async (request, response) => {
  try {
    response.json(await listArtgroups(request.body, request.user.userId));
  } catch (error) {
    console.error("Failed to load art groups from the database.", error);
    response.status(500).json({ message: "Failed to load art groups." });
  }
});

router.get("/joinable", artistOnly, async (request, response) => {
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

router.get("/war", artistOnly, async (request, response) => {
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

router.post("/war", artistOnly, async (request, response) => {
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

router.get("/mine", artistOnly, async (request, response) => {
  try {
    response.json(await getSelfArtgroup(request.body, request.user.userId));
  } catch (error) {
    console.error("Failed to load the artist's art group.", error);
    response.status(500).json({ message: "Failed to load your art group." });
  }
});

router.get("/administration", artistOnly, async (request, response) => {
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

router.get("/:id/board", artistOnly, async (request, response) => {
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

router.put("/:id/board", artistOnly, async (request, response) => {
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

router.patch("/:id/board-permissions", artistOnly, async (request, response) => {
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
  "/:id/requests/:artistId/accept",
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
  "/:id/requests/:artistId",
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
  "/:id/members/:artistId",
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

router.delete("/:id/leave", artistOnly, async (request, response) => {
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

router.get("/:id", artistOnly, async (request, response) => {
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

router.post("/:id/join", artistOnly, async (request, response) => {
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

router.post("/", artistOnly, async (request, response) => {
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

router.put("/:id", artistOnly, async (request, response) => {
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

router.delete("/:id", artistOnly, async (request, response) => {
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
