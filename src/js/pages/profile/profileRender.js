import { applyProfileTheme } from "/src/shared/profileThemes.js";
import {
  renderUsername, renderName, renderVerified, renderPronouns, renderPfp, renderPfpShape, renderBanner, renderBio,
} from "./profileHeader.js";
import { renderLinks } from "./links.js";
import { renderAboutMenu } from "./aboutRender.js";
import { renderStats } from "./profileStats.js";
import { renderMusic } from "./profileMusic.js";
import { renderAboutPreview } from "./aboutPreview.js";

export function renderProfile(data) {
  applyProfileTheme(data.media?.profileTheme);
  renderUsername(data.user);
  renderName(data.user);
  renderVerified(data.user);
  renderPfp(data.media);
  renderPfpShape(data.user);
  renderBanner(data.media);
  renderMusic(data.media);
  renderPronouns(data.about);
  renderBio(data.moreInfos);
  renderLinks(data.links);
  renderAboutMenu();
  renderAboutPreview();
  renderStats(data.stats);
}
