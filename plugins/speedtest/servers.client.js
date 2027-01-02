export const AUTOMATIC = "auto";

const librespeed = (id, label, backend) => ({
  id: String(id),
  label,
  downloadUrl: `${backend}garbage.php`,
  uploadUrl: `${backend}empty.php`,
  pingUrl: `${backend}empty.php`,
});

// The LibreSpeed entries follow the public list at librespeed.org/backend-servers/servers.php, keeping only servers
// that answer browser (CORS) requests.
const SERVERS = [
  {
    id: "cloudflare",
    labelKey: "cloudflareServer",
    // Cloudflare answers from its nearest data centre and refuses single downloads of 100 MB or more, so each stream
    // asks for 25 MB at a time.
    downloadUrl: "https://speed.cloudflare.com/__down?bytes=25000000",
    uploadUrl: "https://speed.cloudflare.com/__up",
    pingUrl: "https://speed.cloudflare.com/__down?bytes=0",
    // Its CORS rules allow Content-Type but not Content-Encoding.
    isPlainUpload: true,
  },
  { id: "mlab", labelKey: "mlabServer", isMlab: true },
  librespeed(51, "Amsterdam, Netherlands (Clouvider)", "https://ams.speedtest.clouvider.net/backend/"),
  librespeed(94, "Amsterdam, Netherlands (Sharktech)", "https://amsspeed.sharktech.net/backend/"),
  librespeed(104, "Argalasti, Magnesia, Greece (Cosmote)", "https://argalasti.skoultsos.eu/backend/"),
  librespeed(53, "Atlanta, United States (Clouvider)", "https://atl.speedtest.clouvider.net/backend/"),
  librespeed(106, "Belgrade, Serbia (SOX)", "https://speedtest1.sox.rs/librespeed/backend/"),
  librespeed(93, "Chicago, USA (Sharktech)", "https://chispeed.sharktech.net/backend/"),
  librespeed(92, "Denver, USA (Sharktech)", "https://denspeed.sharktech.net/backend/"),
  librespeed(109, "Detroit, Michigan (RackGenius)", "https://librespeed-dtw.rackgenius.com/backend/"),
  librespeed(50, "Frankfurt, Germany (Clouvider)", "https://fra.speedtest.clouvider.net/backend/"),
  librespeed(105, "Frankfurt, Germany (FS IT-Systeme GmbH)", "https://speed.fs-it.systems/backend/"),
  librespeed(100, "Grand Rapids, Michigan (RackGenius)", "https://mispeed.rackgenius.com/backend/"),
  librespeed(90, "Las Vegas, USA (Sharktech)", "https://lasspeed.sharktech.net/backend/"),
  librespeed(49, "London, England (Clouvider)", "https://lon.speedtest.clouvider.net/backend/"),
  librespeed(91, "Los Angeles, USA (Sharktech)", "https://laxspeed.sharktech.net/backend/"),
  librespeed(54, "Los Angeles, United States (1) (Clouvider)", "https://la.speedtest.clouvider.net/backend/"),
  librespeed(52, "New York, United States (2) (Clouvider)", "https://nyc.speedtest.clouvider.net/backend/"),
  librespeed(74, "Poznan, Poland (INEA)", "https://speedtest.kamilszczepanski.com/"),
  librespeed(79, "Prague, Czech Republic (CESNET)", "https://speedtest.cesnet.cz/backend/"),
  librespeed(85, "Prague, Czech Republic (Turris)", "https://librespeed.turris.cz/backend/"),
  librespeed(35, "Roma, Italy (GARR)", "https://st-be-rm2.infra.garr.it/"),
];

export const offeredServers = ({ offersMlab }) => SERVERS.filter(({ isMlab }) => offersMlab || !isMlab);

// M-Lab publishes every test, including the visitor's IP address, as open data, so Automatic skips it unless the
// instance opts in.
export const automaticServers = ({ isMlabAutomatic }) => SERVERS.filter(({ isMlab }) => isMlabAutomatic || !isMlab);

export const serverName = ({ label, labelKey }, t) => label ?? t(labelKey);
