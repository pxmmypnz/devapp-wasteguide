/* Mobile app text in every language (EN / TH / 中文 / 한국어): the per-area files merged into one STR object. */
import { COMMON } from './common.js';
import { SCAN } from './scan.js';
import { MAP } from './map.js';
import { REPORT } from './report.js';
import { REWARD } from './reward.js';
import { PROFILE } from './profile.js';

export const STR = { ...COMMON, ...SCAN, ...MAP, ...REPORT, ...REWARD, ...PROFILE };
