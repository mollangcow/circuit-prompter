// app.parts: the plan's parts on the camera photo. project.components holds
// the plan's non-resistor parts and project.detectedBoxes their boxes
// (see plan-parts.mjs for both shapes).
import {partsOfPlan, boxesFromRegions, regionsOf} from './plan-parts.mjs';

export function createParts(ctx) {
  const {app} = ctx;
  let registered = null;

  return {
    // The plan's parts become the project's components. `regions` ({partId:{x,y,w,h}})
    // replace the boxes ({} clears them; null keeps the current boxes); `snapshot`
    // is shown as the photo (one the person did not take).
    register(plan, regions = null, snapshot = null) {
      const project = app.project();
      if (!project || !plan) return;
      registered = plan;
      project.components = partsOfPlan(plan, project.components);
      if (regions) project.detectedBoxes = boxesFromRegions(plan, project.components, regions);
      if (snapshot) {
        const state = app.state();
        if (state) state.scanShot = false;
        ctx.view.setSnapshot(snapshot);
      }
      ctx.boxes.render();
      app.save();
      app.chat?.refresh?.();
      ctx.view.refit();
    },
    regions: () => regionsOf(app.project()?.components, app.project()?.detectedBoxes),
    list: () => app.project()?.components || [],
    selected: () => ctx.selection.ids(),
    // The plan the parts follow: the project's current plan, else the last one registered.
    plan: () => app.hooks.planNow?.() || registered,
  };
}
