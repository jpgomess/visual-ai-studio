cd "C:\Users\JPG\jpg\OpenCode\Projects\Visual AI"
rm -f "C:\tmp\vite-out.txt" "C:\tmp\vite-err.txt"
npx vite > "C:\tmp\vite-out.txt" 2>"C:\tmp\vite-err.txt" &
echo "VITE_PID:%!"
timeout /t 5 >nul
echo "Checking if vite is up..."
curl -s http://localhost:5173/ > NUL 2>&1 && echo "VITE_UP" || echo "VITE_DOWN"
echo "Running electron..."
npx electron . 2>&1