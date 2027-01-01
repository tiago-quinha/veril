package com.legeros.app;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class LegerUrlsTest {
    private static final String CURRENT = "https://getveril.com";

    @Test
    public void replacesMissingAndRetiredAddresses() {
        assertEquals(CURRENT, LegerUrls.resolve(null, CURRENT));
        assertEquals(CURRENT, LegerUrls.resolve("", CURRENT));
        assertEquals(CURRENT, LegerUrls.resolve("https://getveril.vercel.app", CURRENT));
        assertEquals(CURRENT, LegerUrls.resolve("https://leger-os.vercel.app", CURRENT));
    }

    @Test
    public void keepsOtherSavedAddresses() {
        assertEquals("https://staging.example.com", LegerUrls.resolve("https://staging.example.com", CURRENT));
    }

    @Test
    public void keepsTheDeviceTokenWhenThePageSendsABareAddress() {
        String signed = "https://getveril.com/d/0123456789abcdef0123456789abcdef";
        assertEquals(signed, LegerUrls.keepToken(signed, "u1", CURRENT, "u1"));
        assertEquals(signed, LegerUrls.keepToken(signed, "u1", CURRENT, null));
    }

    @Test
    public void takesTheNewAddressForAnotherPersonOrANewToken() {
        String signed = "https://getveril.com/d/0123456789abcdef0123456789abcdef";
        String other = "https://getveril.com/d/ffffffffffffffffffffffffffffffff";
        assertEquals(CURRENT, LegerUrls.keepToken(signed, "u1", CURRENT, "u2"));
        assertEquals(other, LegerUrls.keepToken(signed, "u1", other, "u1"));
        assertEquals(CURRENT, LegerUrls.keepToken(null, "u1", CURRENT, "u1"));
    }
}
