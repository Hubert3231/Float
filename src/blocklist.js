'use strict';
// Wbudowana lista domen reklam i śledzenia (działa offline). Dopasowanie obejmuje też subdomeny.

const ADS = `
doubleclick.net googlesyndication.com googleadservices.com adservice.google.com pagead2.googlesyndication.com
2mdn.net adnxs.com adsrvr.org advertising.com rubiconproject.com pubmatic.com openx.net openx.com
casalemedia.com indexww.com smartadserver.com adform.net bidswitch.net criteo.com criteo.net taboola.com
outbrain.com mgid.com revcontent.com media.net amazon-adsystem.com yieldmo.com teads.tv sharethrough.com
gumgum.com 3lift.com triplelift.com spotxchange.com spotx.tv lijit.com sovrn.com contextweb.com
serving-sys.com sizmek.com mookie1.com adition.com adtech.com adtechus.com yieldlab.net improvedigital.com
adkontekst.pl adocean.pl adocean-global.com emetriq.de zedo.com adbrite.com adbureau.net admeld.com
adnxs-simple.com adscale.de appnexus.com bannerflow.com bidtheatre.com connectad.io conversantmedia.com
carbonads.com carbonads.net buysellads.com ads-twitter.com ads.linkedin.com ads.yahoo.com
ads.pinterest.com ads.tiktok.com an.yandex.ru adfox.ru adriver.ru popads.net popcash.net propellerads.com
exoclick.com juicyads.com trafficjunky.net trafficfactory.biz clickadu.com hilltopads.net adsterra.com
adcash.com richpush.co mediavine.com ad.gt adthrive.com cafemedia.com moatads.com adsafeprotected.com
doubleverify.com iasds01.com innovid.com tremorhub.com freewheel.tv fwmrm.net stickyadstv.com
rfihub.com rfihub.net turn.com ib-ibi.com tidaltv.com undertone.com vidazoo.com vidoomy.com
`.split(/\s+/).filter(Boolean);

const TRACKERS = `
google-analytics.com analytics.google.com googletagmanager.com googletagservices.com stats.g.doubleclick.net
scorecardresearch.com quantserve.com quantcount.com hotjar.com hotjar.io mouseflow.com crazyegg.com
fullstory.com logrocket.com logrocket.io smartlook.com clarity.ms bat.bing.com
mixpanel.com mxpnl.com segment.io segment.com amplitude.com heapanalytics.com heap.io
chartbeat.com chartbeat.net parsely.com newrelic.com nr-data.net bugsnag.com
demdex.net omtrdc.net 2o7.net everesttech.net adobedtm.com krxd.net bluekai.com
agkn.com rlcdn.com tapad.com mathtag.com crwdcntrl.net exelator.com eyeota.net
liadm.com id5-sync.com pippio.com addthis.com addthisedge.com sharethis.com
analytics.twitter.com analytics.tiktok.com ct.pinterest.com tr.snapchat.com sc-static.net
px.ads.linkedin.com snap.licdn.com mc.yandex.ru metrika.yandex.ru top-fwz1.mail.ru counter.yadro.ru
gemius.pl gemius.com hit.gemius.pl stat.onet.pl hit.stat24.com stat24.com
nielsen.com imrworldwide.com comscore.com sitescout.com
optimizely.com abtasty.com vwo.com visualwebsiteoptimizer.com
branch.io app.link kochava.com singular.net adjust.com appsflyer.com
onesignal.com pushwoosh.com
taboolasyndication.com
bounceexchange.com wunderkind.co
fbcdn-analytics.com
tiqcdn.com tealiumiq.com
trackjs.com
statcounter.com histats.com
`.split(/\s+/).filter(Boolean);

// Dokładne wzorce adresów dla usług, których domeny główne są też „normalnymi” stronami.
const URL_PATTERNS = [
  /^https?:\/\/(www\.)?facebook\.com\/tr[/?]/i,
  /^https?:\/\/connect\.facebook\.net\/[^/]+\/fbevents\.js/i,
  /^https?:\/\/(www\.)?facebook\.com\/(plugins\/|common\/)?(tr|impression\.php)/i,
  /^https?:\/\/(www\.)?linkedin\.com\/px\//i,
  /^https?:\/\/(www\.)?twitter\.com\/i\/adsct/i,
  /^https?:\/\/t\.co\/i\/adsct/i,
  /^https?:\/\/(www\.)?youtube\.com\/pagead\//i,
  /^https?:\/\/(www\.)?google\.[a-z.]+\/(pagead|ads)\//i,
  /^https?:\/\/(www\.)?bing\.com\/(fd\/ls\/|action\/)/i,
];

const TRACKING_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'utm_name',
  'fbclid', 'gclid', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'yclid', 'twclid', 'ttclid',
  'mc_eid', 'mc_cid', 'igshid', '_hsenc', '_hsmi', 'mkt_tok', 'vero_id', 'oly_enc_id', 'oly_anon_id',
];

module.exports = { ADS, TRACKERS, URL_PATTERNS, TRACKING_PARAMS };
