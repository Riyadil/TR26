@echo off
REM Runs the five Security Desk test queries and shows each query with its output table.
REM Double-click this file, or run it with a query number (1-5) to show one query.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install Node.js 24 from https://nodejs.org/ and try again.
  pause
  exit /b 1
)
mode con: cols=220 lines=60 >nul 2>nul
node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');const fs=require('fs');const db=new DatabaseSync('security-desk.db',{readOnly:true});const blocks=fs.readFileSync('test_queries.sql','utf8').replace(/\r/g,'').split(/\n(?=-- Query )/).slice(1);const pick=process.argv[1];if(pick){if(['1','2','3','4','5'].indexOf(pick)==-1){console.log('Usage: run_test_queries.bat [1-5]');process.exit(1)}}blocks.forEach(function(b,i){if(pick){if(Number(pick)-1-i){return}}const text=b.trim();const rows=db.prepare(text).all();console.log('');console.log('='.repeat(100));console.log(text);console.log('-'.repeat(100));console.log(rows.length+(rows.length==1?' row':' rows'));console.table(rows)})" %1
echo.
pause
