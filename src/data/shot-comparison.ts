// Four video models on the pouring shot. Without `models` the page shows nothing about it.
// Times, costs and licences: 6-porownanie/wyniki.json. Scores: 6-porownanie/oceny-w-ciemno.md.
import type { ShotComparison } from './types';
import wan from '../assets/evening/model-wan.mp4';
import wanPoster from '../assets/evening/model-wan.webp';
import ltx from '../assets/evening/model-ltx.mp4';
import ltxPoster from '../assets/evening/model-ltx.webp';
import happywan from '../assets/evening/model-happywan.mp4';
import happywanPoster from '../assets/evening/model-happywan.webp';
import kling from '../assets/evening/model-kling.mp4';
import klingPoster from '../assets/evening/model-kling.webp';

export const comparison: ShotComparison = {
  shot: 'Every model got the same photo and the same prompt: water pours from the pitcher into the glass. Each had one try, so this is an example, not a ranking.',
  judged: 'Gemini scored each film on its own, without the names of the models. Bartosz gave no scores. He compared films marked only with letters and picked the most natural one. It turned out to be Kling 4.5 preview.',
  models: [
    {
      id: 'wan',
      name: 'Wan 2.2 5B',
      src: wan,
      poster: wanPoster,
      alt: 'A thin stream of water runs into the glass, but the water level stays the same',
      note: 'The water level does not rise, so Gemini found it not usable without fixes.',
      time: '31 min on a MacBook',
      cost: '0 credits',
      scores: { pattern: 5, hand: 5, water: 2, background: 5 },
      licence: 'Apache 2.0',
      licenceUrl: 'https://github.com/Wan-Video/Wan2.2/blob/main/LICENSE.txt',
    },
    {
      id: 'ltx',
      name: 'LTX-2.5 distilled',
      src: ltx,
      poster: ltxPoster,
      alt: 'The glass fills up, and the hand lifts the pitcher a little',
      note: 'The glass fills up. The hand and the pitcher drift up a little.',
      time: 'about 28 s, cloud',
      cost: '4.14 credits',
      scores: { pattern: 5, hand: 5, water: 5, background: 5 },
      licence: 'LTX-2.x Community License',
      licenceUrl: 'https://github.com/Lightricks/LTX-2/blob/main/LICENSE-2_x',
    },
    {
      id: 'happywan',
      name: 'HappyWan',
      src: happywan,
      poster: happywanPoster,
      alt: 'The glass fills up slowly, and the hand and the pitcher stand still',
      note: 'The water rises a little too slowly for such a stream. Near the end a dark spot shows up at the edge of the glass.',
      time: 'about 216 s, cloud',
      cost: '120.69 credits',
      scores: { pattern: 5, hand: 5, water: 4, background: 5 },
      licence: 'Alibaba Cloud terms',
      licenceUrl: 'https://www.alibabacloud.com/help/en/legal/latest/alibaba-cloud-international-website-product-terms-of-service-v-3-8-0',
    },
    {
      id: 'kling',
      name: 'Kling 4.5 preview',
      src: kling,
      poster: klingPoster,
      alt: 'The glass fills up, and the hand and the pitcher hardly move',
      warning: 'Only for comparison, not used in the ad',
      note: 'The hand and the pitcher hardly move. Made in 1080p and shown smaller here.',
      time: 'about 218 s, cloud',
      cost: '296.90 credits',
      scores: { pattern: 5, hand: 5, water: 5, background: 5 },
      licence: 'Kling user policy: no commercial use without written consent',
      licenceUrl: 'https://kling.ai/docs/user-policy',
    },
  ],
  notes: [
    'The films are cut to the same 3.4 seconds, and the page shows only the left part of each frame. Wan and LTX also got a list of things to avoid, which the other two do not accept.',
    'The times are not equal measurements. In the cloud it is roughly the time from sending the job to its entry in the billing, with the queue. On the MacBook it is only the computing.',
    'The Kling film was made in 1080p and the others in about 720p, so the prices are not for the same size.',
    'None of these four films is in the ad. The water in the ad comes from another run of Wan 2.2 5B.',
  ],
};
