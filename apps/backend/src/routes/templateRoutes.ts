import { Router } from "express";
import * as templateService from "../services/templateService";

const router = Router();

// GET /api/templates
router.get("/", async (req, res) => {
  try {
    const ownerId = req.user?.id || 'system';
    const templates = await templateService.getTemplates(ownerId);
    res.json(templates);
  } catch (error) {
    console.error("Failed to fetch templates:", error);
    res.status(500).json({ error: "Failed to fetch templates" });
  }
});

// GET /api/templates/:id
router.get("/:id", async (req, res) => {
  try {
    const ownerId = req.user?.id || 'system';
    const template = await templateService.getTemplateById(req.params.id, ownerId);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }
    res.json(template);
  } catch (error) {
    console.error("Failed to fetch template:", error);
    res.status(500).json({ error: "Failed to fetch template" });
  }
});

// POST /api/templates
router.post("/", async (req, res) => {
  try {
    const { name, content } = req.body;
    const ownerId = req.user?.id || 'system';
    if (!name || !content) {
      return res.status(400).json({ error: "Name and content are required" });
    }
    const template = await templateService.createTemplate(ownerId, { name, content });
    res.status(201).json(template);
  } catch (error) {
    console.error("Failed to create template:", error);
    res.status(500).json({ error: "Failed to create template" });
  }
});

// PUT /api/templates/:id
router.put("/:id", async (req, res) => {
  try {
    const { name, content } = req.body;
    const ownerId = req.user?.id || 'system';
    const template = await templateService.updateTemplate(req.params.id, ownerId, { name, content });
    res.json(template);
  } catch (error) {
    console.error("Failed to update template:", error);
    res.status(500).json({ error: "Failed to update template" });
  }
});

// DELETE /api/templates/:id
router.delete("/:id", async (req, res) => {
  try {
    const ownerId = req.user?.id || 'system';
    await templateService.deleteTemplate(req.params.id, ownerId);
    res.status(204).send();
  } catch (error) {
    console.error("Failed to delete template:", error);
    res.status(500).json({ error: "Failed to delete template" });
  }
});

export default router;
