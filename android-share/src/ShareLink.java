package lan.homestream.share;

import java.net.URI;
import java.net.URLEncoder;
import java.io.UnsupportedEncodingException;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class ShareLink {
    private static final String HOME = "http://192.168.1.10:8772/envoyer";
    private static final Pattern WEB = Pattern.compile("https?://[^\\s<>]+", Pattern.CASE_INSENSITIVE);

    private ShareLink() {}

    static String destination(CharSequence text) {
        if (text == null || text.length() > 1800) return null;
        Matcher urls = WEB.matcher(text);
        if (!urls.find()) return null;
        String link = urls.group().replaceFirst("[).,\\]]+$", "");
        if (urls.find()) return null;
        try {
            URI uri = URI.create(link);
            String host = uri.getHost();
            if (host == null || uri.getRawUserInfo() != null || uri.getPort() != -1) return null;
            switch (host.toLowerCase(Locale.ROOT)) {
                case "youtube.com":
                case "www.youtube.com":
                case "m.youtube.com":
                case "music.youtube.com":
                case "youtu.be":
                    return HOME + "#url=" + URLEncoder.encode(link, "UTF-8");
                default:
                    return null;
            }
        } catch (IllegalArgumentException | UnsupportedEncodingException invalid) {
            return null;
        }
    }
}
