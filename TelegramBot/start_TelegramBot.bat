@echo off
echo.
echo ======================================================
echo.
echo  Avvio del Telegram Bot...
echo.
echo  Questo potrebbe richiedere qualche minuto al primo avvio.
echo  Non chiudere questa finestra.
echo.
echo ======================================================
echo.

REM Naviga alla directory dove si trova lo script Python
cd /D "C:\xampp\htdocs\ordinazioni\TelegramBot"

REM Avvia lo script Python
python bot.py

echo.
echo ======================================================
echo.
echo  Telegram Bot avviato con Successo!
echo.
echo ======================================================
echo.

pause