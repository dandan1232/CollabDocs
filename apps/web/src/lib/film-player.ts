import { createPaperBook } from "./paper-book";
import { createGalleryRoom } from "./gallery-room";
import { createTravelGlobe } from "./travel-globe";
import { createPaperSlide } from "./paper-slide";
import { drawCaptions } from "./film-captions";
import { frameAt, type FilmProject, type Template } from "./film-project";

export function makePlayer(canvas: HTMLCanvasElement, template: Template) {
  const draw = {
    book: createPaperBook,
    slide: createPaperSlide,
    gallery: createGalleryRoom,
    globe: createTravelGlobe,
  }[template](canvas);
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  return (
    seconds: number,
    project: FilmProject,
    label: string,
    images: Map<string, HTMLImageElement>,
  ) => {
    const { scenes, yaw, transition } = project;
    const { index, offset, progress } = frameAt(scenes, seconds);
    const scene = scenes[index];
    draw({
      ...scene,
      images,
      scenes,
      subtitle: project.captions === "none" ? scene.subtitle : "",
      label,
      index,
      count: scenes.length,
      progress: reducedMotion ? 0.45 : progress,
      yaw,
      image: scene.imageUrl ? images.get(scene.imageUrl) : undefined,
      reducedMotion,
      skipTurn: transition !== "auto",
    });
    drawCaptions(
      canvas,
      scene.subtitle,
      project.captions,
      progress,
      reducedMotion,
    );
    if (!reducedMotion && transition === "fade" && index > 0 && offset < 0.42) {
      const ctx = canvas.getContext("2d")!;
      ctx.save();
      ctx.globalAlpha = 1 - offset / 0.42;
      ctx.fillStyle = "#f6f3ec";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  };
}
