import { prisma } from "../config/database";

export const getTemplates = async () => {
  return await prisma.template.findMany({
    orderBy: { updatedAt: "desc" },
  });
};

export const getTemplateById = async (id: string) => {
  return await prisma.template.findUnique({
    where: { id },
  });
};

export const createTemplate = async (data: { name: string; content: string }) => {
  return await prisma.template.create({
    data,
  });
};

export const updateTemplate = async (id: string, data: { name?: string; content?: string }) => {
  return await prisma.template.update({
    where: { id },
    data,
  });
};

export const deleteTemplate = async (id: string) => {
  return await prisma.template.delete({
    where: { id },
  });
};
