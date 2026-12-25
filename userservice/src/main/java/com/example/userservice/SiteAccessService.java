package com.example.userservice;

import com.example.sharedlib.redis.RedisStore;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.List;
import static org.springframework.http.HttpStatus.*;

/** An invitation admits a browser to the website; normal account authentication still applies. */
@Service
public class SiteAccessService {
    public static final String COOKIE = "travelapp_site_access";
    private static final String REDEEM = """
            if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
            redis.call('SET', KEYS[2], '1', 'EX', ARGV[1])
            redis.call('SET', KEYS[3], ARGV[2], 'EX', ARGV[1])
            redis.call('DEL', KEYS[1])
            return 1
            """;
    private final RedisStore redis;
    private final boolean enabled;
    private final boolean secure;
    private final long lifetime;
    private final SecureRandom random = new SecureRandom();

    public SiteAccessService(RedisStore redis, @Value("${site-access.enabled:false}") boolean enabled,
            @Value("${site-access.ttl-seconds:604800}") long lifetime,
            @Value("${security.web-session.secure:false}") boolean secure) {
        if (lifetime < 3600 || lifetime > 2592000) {
            throw new IllegalArgumentException("Site access lifetime must be 1 hour to 30 days");
        }
        this.redis = redis; this.enabled = enabled; this.lifetime = lifetime; this.secure = secure;
    }

    public boolean allowed(String token) {
        if (!enabled) return true;
        if (!validToken(token)) return false;
        try {
            String inviteId = redis.get("site:session:" + hash(token));
            return validToken(inviteId) && "1".equals(redis.get("site:grant:" + inviteId));
        } catch (RuntimeException ex) {
            // Fail closed: loss of Redis must never make the website public.
            throw new AuthException(SERVICE_UNAVAILABLE, "Site access verification is unavailable");
        }
    }

    public ResponseCookie accept(String code, String previous) {
        if (!enabled) throw new AuthException(NOT_FOUND, "Site invitations are disabled");
        // Opening another invite in an already admitted browser must not consume it.
        if (allowed(previous)) return null;
        if (!validToken(code)) throw new AuthException(FORBIDDEN, "Invalid or expired invitation");
        byte[] bytes = new byte[32]; random.nextBytes(bytes);
        String token = HexFormat.of().formatHex(bytes);
        String inviteId = hash(code);
        Object result;
        try {
            result = redis.eval(REDEEM, List.of("site:invite:" + inviteId, "site:grant:" + inviteId,
                            "site:session:" + hash(token)), List.of(Long.toString(lifetime), inviteId));
        } catch (RuntimeException ex) {
            throw new AuthException(SERVICE_UNAVAILABLE, "Site access verification is unavailable");
        }
        if (!(result instanceof Number number) || number.longValue() != 1) {
            throw new AuthException(FORBIDDEN, "Invalid or expired invitation");
        }
        return ResponseCookie.from(COOKIE, token).path("/").httpOnly(true).secure(secure)
                .sameSite("Lax").maxAge(lifetime).build();
    }

    private static boolean validToken(String value) { return value != null && value.matches("[a-f0-9]{64}"); }
    private static String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }
}
