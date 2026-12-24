package main

import (
	"testing"
)

func TestFirebaseClientOptions(t *testing.T) {
	opts, err := firebaseClientOptions("")
	if err != nil || len(opts) != 0 {
		t.Fatalf("expected empty options for empty env, got len=%d err=%v", len(opts), err)
	}

	opts2, err := firebaseClientOptions(`{"type":"service_account","project_id":"apotek-bdf28"}`)
	if err != nil || len(opts2) != 1 {
		t.Fatalf("expected 1 option for JSON credential, got len=%d err=%v", len(opts2), err)
	}

	if _, err := firebaseClientOptions("not-json"); err == nil {
		t.Fatal("expected error for malformed credential JSON")
	}
}
