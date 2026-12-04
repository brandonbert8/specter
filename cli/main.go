package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/mem"
	"github.com/shirou/gopsutil/v4/process"
	"github.com/shirou/gopsutil/v4/sensors"
)

const interval = time.Minute

// Set this to the deployed Next.js base URL before producing the Windows executable.
var serverBaseURL = "http://localhost:3000"

type config struct {
	DeviceID string `json:"device_id"`
	APIKey   string `json:"api_key"`
}

type processInfo struct {
	PID           int32   `json:"pid"`
	Name          string  `json:"name"`
	CPUPercent    float64 `json:"cpu_percent"`
	MemoryPercent float32 `json:"memory_percent"`
}

type snapshot struct {
	CollectedAt     time.Time     `json:"collected_at"`
	OS              string        `json:"os"`
	CPUPercent      float64       `json:"cpu_percent"`
	RAMTotalGB      float64       `json:"ram_total_gb"`
	RAMUsedPercent  float64       `json:"ram_used_percent"`
	DiskTotalGB     float64       `json:"disk_total_gb"`
	DiskUsedPercent float64       `json:"disk_used_percent"`
	CPUTempCelsius  *float64      `json:"cpu_temp_celsius"`
	TopCPUProcesses []processInfo `json:"top_cpu_processes"`
	TopRAMProcesses []processInfo `json:"top_ram_processes"`
}

type report struct {
	DeviceID string   `json:"device_id"`
	Hostname string   `json:"hostname"`
	OS       string   `json:"os"`
	LocalIP  string   `json:"local_ip"`
	Snapshot snapshot `json:"snapshot"`
}

var errInvalidAPIKey = errors.New("invalid API key")

func main() {
	key := flag.String("key", "", "Clave API de tu cuenta Specter")
	flag.Parse()
	fmt.Println("Specter CLI")
	fmt.Println("Iniciando sesión...")
	settings, err := loadConfig()
	if err != nil {
		settings = config{DeviceID: newID()}
	}
	if strings.TrimSpace(*key) != "" {
		settings.APIKey = strings.TrimSpace(*key)
	}
	if settings.APIKey == "" {
		fmt.Println("No se pudo iniciar sesión: falta la API key.")
		fmt.Println("Ejecuta: specter.exe --key <tu_api_key>")
		os.Exit(1)
	}

	client := &http.Client{Timeout: 20 * time.Second}
	fmt.Println("Validando API key...")
	if err := validateSession(client, settings.APIKey); err != nil {
		if errors.Is(err, errInvalidAPIKey) {
			fmt.Println("No se pudo iniciar sesión: la API key es incorrecta o fue revocada.")
		} else {
			fmt.Printf("No se pudo iniciar sesión: no se pudo conectar con Specter (%v).\n", err)
		}
		os.Exit(1)
	}
	if err := saveConfig(settings); err != nil {
		fmt.Printf("Sesión validada, pero no se pudo guardar la configuración: %v\n", err)
		os.Exit(1)
	}
	fmt.Println("Sesión conectada.")
	fmt.Println("Enviando telemetría cada minuto. Puedes cerrar esta ventana para detener Specter.")
	runLoop(settings, client)
}

func runLoop(settings config, client *http.Client) {
	logFile, err := os.OpenFile(logPath(), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if err == nil {
		defer logFile.Close()
		log.SetOutput(io.MultiWriter(os.Stderr, logFile))
	} else {
		log.SetOutput(os.Stderr)
	}
	for {
		payload, collectErr := collect(settings.DeviceID)
		if collectErr != nil {
			log.Printf("No se pudo recopilar telemetría: %v", collectErr)
		} else if sendErr := send(client, payload, settings.APIKey); sendErr != nil {
			if errors.Is(sendErr, errInvalidAPIKey) {
				log.Print("La sesión dejó de ser válida. Revisa o vuelve a generar la API key.")
				return
			}
			log.Printf("No se pudo enviar la telemetría; se reintentará en un minuto: %v", sendErr)
		} else {
			log.Print("Telemetría enviada correctamente.")
		}
		time.Sleep(interval)
	}
}

func validateSession(client *http.Client, apiKey string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(serverBaseURL, "/")+"/api/auth/cli", nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, resp.Body)
	if resp.StatusCode == http.StatusUnauthorized {
		return errInvalidAPIKey
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		if resp.StatusCode == http.StatusUnauthorized {
			return errInvalidAPIKey
		}
		return fmt.Errorf("el servidor respondi? %s", resp.Status)
	}
	return nil
}

func configPath() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	dir := filepath.Join(base, "Specter")
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	return filepath.Join(dir, "specter.json"), nil
}
func loadConfig() (config, error) {
	path, err := configPath()
	if err != nil {
		return config{}, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return config{}, err
	}
	var c config
	err = json.Unmarshal(data, &c)
	if err == nil && c.DeviceID == "" {
		err = errors.New("Configuración incompleta de Specter")
	}
	return c, err
}
func saveConfig(c config) error {
	path, err := configPath()
	if err != nil {
		return err
	}
	data, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, data, 0600)
}

func logPath() string {
	path, err := configPath()
	if err != nil {
		return ""
	}
	return filepath.Join(filepath.Dir(path), "telemetry.log")
}
func newID() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("%032x", time.Now().UnixNano())
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	h := hex.EncodeToString(b)
	return h[:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:]
}

func collect(id string) (report, error) {
	name, err := os.Hostname()
	if err != nil {
		return report{}, err
	}
	usage, err := cpu.Percent(time.Second, false)
	if err != nil {
		return report{}, err
	}
	memory, err := mem.VirtualMemory()
	if err != nil {
		return report{}, err
	}
	root := os.Getenv("SystemDrive")
	if root == "" {
		root = "C:"
	}
	diskInfo, err := disk.Usage(root)
	if err != nil {
		return report{}, err
	}
	processes, _ := process.Processes()
	rows := make([]processInfo, 0, len(processes))
	for _, p := range processes {
		pname, e1 := p.Name()
		pCPU, e2 := p.CPUPercent()
		pMem, e3 := p.MemoryPercent()
		if e1 == nil && e2 == nil && e3 == nil {
			rows = append(rows, processInfo{PID: p.Pid, Name: pname, CPUPercent: pCPU, MemoryPercent: pMem})
		}
	}
	byCPU := append([]processInfo(nil), rows...)
	sort.Slice(byCPU, func(i, j int) bool { return byCPU[i].CPUPercent > byCPU[j].CPUPercent })
	byRAM := append([]processInfo(nil), rows...)
	sort.Slice(byRAM, func(i, j int) bool { return byRAM[i].MemoryPercent > byRAM[j].MemoryPercent })
	if len(byCPU) > 5 {
		byCPU = byCPU[:5]
	}
	if len(byRAM) > 5 {
		byRAM = byRAM[:5]
	}
	hostInfo, _ := host.Info()
	osName := runtime.GOOS
	if hostInfo != nil && hostInfo.Platform != "" {
		osName = hostInfo.Platform + " " + hostInfo.PlatformVersion
	}
	temp := (*float64)(nil)
	if readings, e := sensors.SensorsTemperatures(); e == nil {
		for _, sensor := range readings {
			if sensor.Temperature > 0 {
				value := sensor.Temperature
				temp = &value
				break
			}
		}
	}
	reading := snapshot{CollectedAt: time.Now().UTC(), OS: osName, CPUPercent: usage[0], RAMTotalGB: round(float64(memory.Total) / 1073741824), RAMUsedPercent: memory.UsedPercent, DiskTotalGB: round(float64(diskInfo.Total) / 1073741824), DiskUsedPercent: diskInfo.UsedPercent, CPUTempCelsius: temp, TopCPUProcesses: byCPU, TopRAMProcesses: byRAM}
	return report{DeviceID: id, Hostname: name, OS: osName, LocalIP: localIP(), Snapshot: reading}, nil
}
func localIP() string {
	interfaces, err := net.Interfaces()
	if err != nil {
		return ""
	}
	for _, iface := range interfaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := iface.Addrs()
		for _, addr := range addrs {
			var ip net.IP
			switch v := addr.(type) {
			case *net.IPNet:
				ip = v.IP
			case *net.IPAddr:
				ip = v.IP
			}
			if ip != nil && ip.To4() != nil {
				return ip.String()
			}
		}
	}
	return ""
}
func round(value float64) float64 { return float64(int(value*100+0.5)) / 100 }
func send(client *http.Client, payload report, apiKey string) error {
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(serverBaseURL, "/")+"/api/devices/telemetry", bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+apiKey)
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("servidor respondió %s", resp.Status)
	}
	return nil
}
