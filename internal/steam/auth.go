package steam

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

const openIDEndpoint = "https://steamcommunity.com/openid/login"

var claimedSteamIDRe = regexp.MustCompile(`steamcommunity\.com/openid/id/(\d{17})`)

// StartOpenIDLogin opens a temporary localhost callback server, launches the Steam
// OpenID 2.0 sign-in page in the user's browser, verifies the assertion, and returns the profile.
func StartOpenIDLogin(ctx context.Context, openBrowser func(string)) (Profile, error) {
	if openBrowser == nil {
		return Profile{}, errors.New("função para abrir navegador não configurada")
	}

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return Profile{}, fmt.Errorf("falha ao iniciar servidor local de login Steam: %w", err)
	}
	addr := listener.Addr().(*net.TCPAddr)
	realm := fmt.Sprintf("http://127.0.0.1:%d", addr.Port)
	returnTo := realm + "/steam/callback"

	type authResult struct {
		steamID string
		err     error
	}
	resCh := make(chan authResult, 1)

	mux := http.NewServeMux()
	mux.HandleFunc("/steam/callback", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if q.Get("openid.mode") == "cancel" {
			writeAuthHTML(w, false, "Login cancelado", "Você pode fechar esta aba e voltar ao Pixelnite.")
			select {
			case resCh <- authResult{err: errors.New("login Steam cancelado pelo usuário")}:
			default:
			}
			return
		}

		claimed := q.Get("openid.claimed_id")
		m := claimedSteamIDRe.FindStringSubmatch(claimed)
		if len(m) < 2 {
			writeAuthHTML(w, false, "Resposta inválida da Steam", "Não foi possível identificar sua conta. Tente novamente.")
			select {
			case resCh <- authResult{err: errors.New("não foi possível extrair o SteamID da resposta OpenID")}:
			default:
			}
			return
		}

		valid, vErr := verifyOpenIDAssertion(r.Context(), q)
		if vErr != nil || !valid {
			msg := "Falha ao validar a autenticação com a Steam."
			if vErr != nil {
				msg = vErr.Error()
			}
			writeAuthHTML(w, false, "Falha na verificação", msg)
			select {
			case resCh <- authResult{err: errors.New(msg)}:
			default:
			}
			return
		}

		writeAuthHTML(w, true, "Steam conectada!", "Tudo certo! Você já pode fechar esta aba e voltar para o Pixelnite.")
		select {
		case resCh <- authResult{steamID: m[1]}:
		default:
		}
	})

	server := &http.Server{Handler: mux}
	go func() {
		_ = server.Serve(listener)
	}()
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdownCtx)
	}()

	params := url.Values{}
	params.Set("openid.ns", "http://specs.openid.net/auth/2.0")
	params.Set("openid.mode", "checkid_setup")
	params.Set("openid.return_to", returnTo)
	params.Set("openid.realm", realm)
	params.Set("openid.identity", "http://specs.openid.net/auth/2.0/identifier_select")
	params.Set("openid.claimed_id", "http://specs.openid.net/auth/2.0/identifier_select")

	authURL := openIDEndpoint + "?" + params.Encode()
	openBrowser(authURL)

	waitCtx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()

	select {
	case res := <-resCh:
		if res.err != nil {
			return Profile{}, res.err
		}
		profile, pErr := FetchProfile(res.steamID, "")
		if pErr != nil {
			// Login itself succeeded; return minimal profile so the user stays connected.
			return Profile{
				SteamID:     res.steamID,
				PersonaName: res.steamID,
				ProfileURL:  fmt.Sprintf("https://steamcommunity.com/profiles/%s", res.steamID),
			}, nil
		}
		return profile, nil
	case <-waitCtx.Done():
		if errors.Is(waitCtx.Err(), context.DeadlineExceeded) {
			return Profile{}, errors.New("tempo esgotado aguardando login na Steam")
		}
		return Profile{}, errors.New("login Steam cancelado")
	}
}

func verifyOpenIDAssertion(ctx context.Context, q url.Values) (bool, error) {
	form := url.Values{}
	for k, vals := range q {
		if strings.HasPrefix(k, "openid.") {
			for _, v := range vals {
				form.Add(k, v)
			}
		}
	}
	form.Set("openid.mode", "check_authentication")

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, openIDEndpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return false, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "Pixelnite/1.0")

	resp, err := httpCli.Do(req)
	if err != nil {
		return false, fmt.Errorf("erro ao confirmar login na Steam: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return false, err
	}
	return strings.Contains(string(body), "is_valid:true"), nil
}

func writeAuthHTML(w http.ResponseWriter, ok bool, title string, message string) {
	accent := "#22c58b"
	badge := "CONECTADO"
	if !ok {
		accent = "#ef4444"
		badge = "ATENÇÃO"
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = fmt.Fprintf(w, `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>%s — Pixelnite</title>
<style>
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:#0b1220; color:#f1f5f9; font-family:'Segoe UI',system-ui,sans-serif; }
  .card { width:min(440px,90vw); padding:34px; border-radius:16px; background:#121b2e; border:1px solid rgba(255,255,255,0.14); text-align:center; box-shadow:0 24px 60px rgba(0,0,0,0.5); }
  .badge { display:inline-block; padding:4px 12px; border-radius:999px; font-size:11px; font-weight:700; letter-spacing:0.8px; color:#04131c; background:%s; margin-bottom:14px; }
  h1 { margin:0 0 10px; font-size:24px; }
  p { margin:0; color:#94a3b8; font-size:14.5px; line-height:1.5; }
</style>
</head>
<body>
  <div class="card">
    <span class="badge">%s</span>
    <h1>%s</h1>
    <p>%s</p>
  </div>
</body>
</html>`, title, accent, badge, title, message)
}
