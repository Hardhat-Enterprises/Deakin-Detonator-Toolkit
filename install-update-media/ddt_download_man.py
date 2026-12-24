#!/usr/bin/env python3
import os
import platform
import logging
import subprocess
import shutil
import sys
import argparse
import urllib.request
import json
import configparser

#NOTE: Mise automatically enables corepack

# TODO:
# 1. Reuse existing mise installations - Will be done with the other addition that is part of this program
# 2. Improve path and OS detection.
# 6. Handle incomplete installations and allow recovery.


#Critical
# - Reinstallation is currently impossible after a successful installation
# - The current program doesnt ACTUALLY establish if the OS is kali.
# - DO NOT delete dictionary entries while iterating

#Minor
# - Uninstallation can stop halfway through
# - Installer could verify that the target directory is actually the DDT directory a little better
# - No rollback functionality
# - The installer depends on the current working directory
#NOTE: If I MOVE the python script to the DDT directory itself once its started i get MUCH better path tracking and means that i can uninstall much easier

# - Hardcoded assumptions, such as ~/Desktop, paths that arent quoted
# - Verify symlink ownership before deleting /usr/share/ddt.


# - Make sure i use correctly
#       - os.path.exists()
#       - os.path.isdir()
#       - os.path.isfile()
#       - os.path.islink()


#These provide the javascript and rust code thats needed for the application, not the
#System-level C libraries, header files and compilers
pkgVersions = [
    'libgtk-3-dev', #NOTE:this gets called libgtk-3-dev in the manifest (which is dumb as rocks), gotta deal with it
    'libsoup-3.0-dev', #NOTE: also gets called that with libsoup-3.0-dev
    'libwebkit2gtk-4.1-dev', #NOTE: this stays the same, #the application uses nodejs pretty extensively 
    'pkgconf', #needed for ssl and libraries for cryptographic stuff used by some tools NOTE: This gets called pkgconf
    'libssl-dev', #This needs to be installed after the removal of the nodejs installer
]

#'nodejs' taken nodejs out of the apt installed packages, instead using mise
#'npm' is now managed by mise

#global & const variables
MISE_URL = "https://mise.run"
GIT_REPO = 'https://github.com/Hardhat-Enterprises/Deakin-Detonator-Toolkit'
#Ideally, you shouldn't have to switch anything here, might add in repo switching functionality as part of the GUI

homeDir = os.path.expanduser("~")
#TODO: Add in logic to ensure that it is able to handle errors that are found here

def runStep (cmd, stepName="None"):
    logging.info(f"Running: {stepName}")
    try:
        subprocess.run(cmd, check=True)
    except subprocess.CalledProcessError:
        logging.critical(f"Failed at {stepName}")
        raise
#TODO:
# 1.add a timeout function for the tasks and timeout handling
# 2.add better handling for missing executables 

def seekUsrInput(message):
    while True:
        usrInput = input(message)
        if (usrInput == 'y'):
            return True
                   
        elif (usrInput == "n"):
            return False
        else:
            logging.warning('Invalid entry. Must be (y/n)...')
#TODO: Make this part of the GUI program

#Installs the mise executable
def miseConfiguration():
    if shutil.which("mise"):
        logging.info('previous installation of mise found...')

        miseVers = subprocess.run(['mise', 'version', '--json'], capture_output=True, text=True, check=True).stdout
        miseVersJson = json.loads(miseVers)
        version = miseVersJson['version']
        #TODO: Add in functionality to check against current version installed

        logging.critical('This feature is not implemented yet')
        raise NotImplementedError ('This feature is not implemented yet')

    if shutil.which('mise') is None:
        logging.info('Installing mise with with the mise installer')
        #TODO:
        # 1.add network timeout
        # 2.handle http errors

        miseReq = urllib.request.Request("https://mise.run", headers={'User-Agent': 'curl/8.0'}) #MISE website requires that it isn't authored by a python 3.12 terminal
        logging.info(r"URL Requested as User-Agent 'curl/8.0', due to automated blocking rules at mise.run...")
        
        with urllib.request.urlopen(miseReq) as miseResponse:
            miseScript = miseResponse.read()
        subprocess.run(['sh'], input=miseScript, check=True)
        #TODO: Add controls to control the version of the Mise script

        #This updates the path for the current terminal
        os.environ["PATH"] = f"{os.path.join(homeDir, '.local', 'bin')}:{os.environ['PATH']}"
        os.environ["PATH"] = f"{os.path.join(homeDir, '.local', 'share', 'mise', 'shims')}:{os.environ['PATH']}" #adding the shims for anything mise installs
        
        
        if shutil.which("mise") is None:
            logging.critical('Mise installation failed exiting...')
            raise RuntimeError ('Mise executable not found...')
        
        logging.info(f'Verified mise at: {shutil.which("mise")}. Mise successfully installed')


#main install process that is run with the flag
def installProc(targetDir):
    
    def previousInstallDetected(targetDir, manifestPath):
        logging.warning('There is already a manifest in the location. This means that a previous installation was detected')
        if os.path.isdir(targetDir):
            logging.warning('previous installation folder of DDT detected')
            input = seekUsrInput('Do you want to do a reinstall. This will delete the current DDT directory...')
            match input:
                case True: 
                    shutil.rmtree(manifestPath)
                    runStep(['sudo', 'mkdir', '-p', manifestPath], "Creating a new folder for the manifest...") 

                    shutil.rmtree(targetDir)
                    #runStep(["git", "clone", GIT_REPO, targetDir], "Cloning the repository from the GitHub...") #Commented so that the branch is installed for now
                    runStep(["git", "clone", '-b', 'modification/updated_installer', GIT_REPO, targetDir], "Cloning the repository from the GitHub...")

                case False:
                    logging.info('Exiting installation process...')
                    sys.exit(0)
        else: 
            logging.critical('DDT installation could not be found, previous uninstallation failed, exiting...')
            raise RuntimeError(f'Previous uninstallation/installation failed. Clean up {manifestPath} first... ')

    def createDesktop(targetDir, startScriptPath, installerCompDir, launcherPath):
            runStep(['sudo', 'chmod', '+x', startScriptPath], "Adding executable permissions to the start process")    
            config = configparser.ConfigParser()
            config.optionxform = str #this ensures that config parser does no convert all the keys to lowercase
            config["Desktop Entry"] = {
                "Type" : "Application",
                "Name" : "DDT",
                "Exec" : startScriptPath, #This could break if there WAS a space. However there isnt. Will need to be improved beforehand tho
                "Icon" : os.path.join(installerCompDir, 'logo-dark.png'), #this is a horrible location so eventually id want to change it
                "Path" : targetDir, #this is where it actually executes
                "Terminal" : 'false', #unsure if "utility" really classifies it but nevertheless
                "Categories" : 'Utility'
            }
            #Desktop is garunteed because the user is executing thescript 
            with open(launcherPath, 'w') as launcher: #Desktop MAY not exist. However, kinda not a BIG issue for now
                config.write(launcher, space_around_delimiters=False)
            runStep(['sudo', 'chmod', '+x', launcherPath], "Adding executable permissions to the launcher")


    #Paths used in the program
    rustTomlDir = os.path.join(targetDir, 'src-tauri')
    rustTomlPath = os.path.join(rustTomlDir, 'Cargo.toml')

    installerCompDir = os.path.join(targetDir, 'install-update-media')
    updateEnvPath = os.path.join(installerCompDir, 'update_path.sh')
    startScriptPath = os.path.join(installerCompDir, 'start-ddt.sh')
    manifestPath = os.path.join(os.sep, "var", "lib", "ddt")
    
    launcherPath = os.path.join(homeDir, 'Desktop', 'DDT.desktop')

    runStep(["sudo", "-v"], "Ensuring priveledges for install period...")
    runStep(["sudo", "apt-get", "update", "-y"], "Checking apt for updates to source list...")
    runStep(["sudo", "apt-get", "install", "git", "-y"], "Installing Git...") 
    #TODO: Include Git in the manifest
    
    #installing the repository.
    if os.path.isdir(manifestPath):
        previousInstallDetected(targetDir, manifestPath)
    
    else:
        runStep(['sudo', 'mkdir', '-p', manifestPath], "Creating a folder for the manifest...")    
        #runStep(["git", "clone", GIT_REPO, targetDir], "Cloning the repository from the GitHub...") #and also targets it INTO the directory
        runStep(["git", "clone", '-b', 'modification/updated_installer', GIT_REPO, targetDir], "Cloning the repository from the GitHub...")

    
    #publishing a manifest file to the desired location
    runStep(['sudo', 'touch', '/var/lib/ddt/installManifest.json'], 'Creating the manifest file in /var/lib/installManifest.json...')
    
    #creating the manifest
    #beforeAptCache=subprocess.run(["dpkg-query", "-W", "-f=${binary:Package}\n"], capture_output=True, text=True, check=True)    
    beforeAptCache=subprocess.run(["dpkg-query", "-W", "-f=${Package}\n"], capture_output=True, text=True, check=True).stdout
    installBeforeSet = set(beforeAptCache.splitlines())

    #installing apt packages
    #HACK: Turned this off for testing
    for pkg in pkgVersions:
        runStep(["sudo", "apt-get", "install", "-y", pkg], f"installing {pkg}")

    #manifest creation and comparison against previously found packages
    installManAfter=subprocess.run(["dpkg-query", "-W", "-f=${Package}\n"], capture_output=True, text=True, check=True).stdout
    installedAfterSet = set(installManAfter.splitlines())
    
    installedByDDT = list(installedAfterSet - installBeforeSet)

    miseConfiguration()
    installedByDDT.append('mise')

    subprocess.run(['mise', 'install'], cwd=targetDir, check=True) #installs the processes within the DDT folder (pulling from mise.toml)
    #NOTE: There shouldn't be any need to add the individual programs to the log as this is done through mise automatically (allowing for easy uninstall too)

    runStep(['eval', '"$(mise activate zsh --shims)"'], 'Activating the shims for future sessions')
    runStep(['eval', '"$(mise activate zsh)"'], 'Activating the mise program for better functionality')
    
    #runStep(['sudo', 'chmod', '+x', updateEnvPath], "Adding executable permissions to the path updater")
    #subprocess.run(['./update_path.sh'], cwd = installerCompDir, check=True)
    #FIXME: This currently doesn't work as intended. Additionally rust was removed

    try:
        logging.info(f"Running: yarn install via --immutable") #runStep(["yarn", "install", "--immutable"], "installing yarn") #the yarn.lock is in the target directory
        subprocess.run(['yarn', 'install', '--immutable'], cwd = targetDir, check=True)
        
        logging.info(f'Running: Cargo build --no-default-features')
        subprocess.run(['cargo', 'build', '--no-default-features', '--manifest-path', rustTomlPath], cwd=targetDir, check=True)

    
    except subprocess.CalledProcessError:
        logging.critical(f"Failed at yarn install --immutable") #need to establish what package is actually containing corepack and yarn. Not the current focus of this installer
        raise

    #sys.exit()
    #This also might have to check to cargo.toml files. Not 100 percent sure

    logging.info('Creating a symlink between the two folders')    
    #this is in place to replace copying the exploits file to the usr/share/ddt folder
    runStep(['sudo', 'ln', '-sn', os.path.join(targetDir, 'src-tauri', 'exploits'), '/usr/share/ddt'], 'Copying the files from DDT to /usr/share/ddt') #this HAS to be used to elevate permissions

    #--> I will set hellhounds on the person that decided that the entire application referencing a root folder with elevated permissions from a user application as the location for critical
    #--> Files was a good idea. Over time this has been incorperated into everything within the tool and i hate you! For anyone looking at how to fix that...
    #--> good luck
         
    #writes the manifest to the specified by touch file
    manifestData = json.dumps(installedByDDT, indent=2)
    try:
        subprocess.run(['sudo', 'tee', '/var/lib/ddt/installManifest.json'], input=manifestData, text=True, stdout=subprocess.DEVNULL, check=True) #so much less elegante >:(

    except subprocess.CalledProcessError:
        logging.critical('The manifest write failed due to an unknown error...')
        raise

    createDesktop(targetDir, startScriptPath, installerCompDir, launcherPath)
    logging.info('The installer process completed successfully. Please restart the terminal to use rustc and cargo')
    
    #terminal shortcut using ddt, create a symlink in ~/.local/bin/ddt pointing to start-ddt.sh:



def uninstallProc(deleteDirTarg):
    installerPath = os.path.join(homeDir, 'Desktop', 'DDT.desktop')

    manifestFolderPath = os.path.join(os.sep, "var", "lib", "ddt")
    manifestPath = os.path.join(manifestFolderPath, 'installManifest.json')
    symLinkPath = os.path.join(os.sep, "usr", "share", "ddt")
    
    
    runStep(['sudo', '-v'], 'Elevating the permissions for the uninstall terminal') #this elevates permissions for the underlying bash script

    #Opening everything to do with the manifest    
    if not os.path.exists(manifestPath):
        logging.critical('There is no manifest file to uninstall, preventing uninstallation')
        raise FileNotFoundError 
    logging.info(f'Manifest file found at {manifestPath}...')
    
    with open ('/var/lib/ddt/installManifest.json', 'r', encoding='utf-8') as manifest: #HACK: May have to raise perms here. Unsure
        installedByDDT = json.loads(manifest)
    installedSet = set(installedByDDT)

    removalDict = {
        'mise' : False
    }

    for pkg in pkgVersions:
        removalDict[pkg] = False
        if (pkg in installedSet):
            removalDict[pkg] = True
        else:
            continue

    #might add GUI tickbox functionality here because its COOL
    print('The following libraries will be removed as part of the installation')
    i = 1 
    for key, value in removalDict.items():
        match value:
            case True:
                print(f'{i}. {key} will be removed')
                i+=1
            
            case False:
                continue
    
    input = seekUsrInput('Are you happy with the above packages being removed (y/n): ')

    match input:
        case True:
            logging.info('User selected yes...')

            if (removalDict['mise'] == True):
                if shutil.which('mise'):
                    #uninstalls mise tools
                    runStep(['mise', 'uninstall', '--all'])
                    #uninstalls mise itself
                    runStep(['mise', 'implode', 'config'])
                    
                    del removalDict['mise']

            #for all in the dictionary
            for key, value in removalDict.items(): #HACK: this is kinda ulgy but i really can't be bothered on a bit of a deadline
                match value:
                    case True:
                        runStep(["sudo", "apt-get", "purge", "--auto-remove", "-y", key], f"Uninstalling {key}...")
                        del removalDict[key]

                    case False:
                        continue
        case False:
            logging.info('User selected no')
            logging.info('Exiting process...')
            sys.exit(0)

    if os.path.islink(symLinkPath):
        runStep(['sudo', 'unlink', symLinkPath], 'Removing the simlink from the USR') #this HAS to be used to elevate permissions
    
    if os.path.isdir(deleteDirTarg):
        shutil.rmtree(deleteDirTarg)
    #This is checked by the actual script before running the uninstall process so its kinda just boilerplate

    if os.path.exists(manifestFolderPath):
        runStep(['sudo', 'rm', '-rf', manifestFolderPath], 'Removing the manifest folder...')
    #at this point we have also already established that the manifest exists

    
    if os.path.exists(installerPath):
        os.remove(installerPath)
        logging.info('Removed the installer on the desktop')
    else:
        logging.warning('The installer was not detected')

    logging.info('Uninstallation script complete. Thank you for using the application')

def branchChangeProc(newBranch): #future expandability
    print('Not Expanded')

try:  
    if platform.system() != "Linux":
        raise ValueError("Script only supports Kali Linux") #Still haven't double checked about the kali detection. Should be checking in the /etc/os-releases and the python platform module
        #need to actually make sure its on Kali (not just linux)
    
    if os.geteuid() == 0:
        raise ValueError("Script should not be run as root!")

    #All of the paths used here
    workingDir = os.getcwd()
    targetDir = os.path.join(workingDir, "Deakin-Detonator-Toolkit")
    
    loggingPath = os.path.join(homeDir, "ddt-logs")
    logFile = os.path.join(loggingPath, "installation.log")
    
    loggingExistsBool = os.path.exists(loggingPath) #just a quick check to add to the debug later
    
    os.makedirs(loggingPath, exist_ok=True)
    
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
        handlers=[
            logging.FileHandler(logFile, mode='a', encoding='utf-8'),
            logging.StreamHandler()
        ]
    )

    #just some small logic here to aid in debugging
    if (loggingExistsBool == True):
        logging.debug('Logging folder already found...')

    #functions used by the application
    ##entry point starts below
    
    #look at argparse subpersers
    parser=argparse.ArgumentParser(description="DTT Download Manager")
    #install manager stuff
    parser.add_argument("-i", "--install", action="store_true") #HACK: make this a little more refined as it kinda doesnt work for the user
    parser.add_argument("-u", "--uninstall", action="store_true", help="Uninstall DDT and all of its installed dependancies and folders")
    parser.add_argument("-p", "--path", type=str, help="Path to the DDT folder to uninstall (required)")

    #repo management stuff
    #parser.add_argument('-b', '--branch', type=str, required=True, help='Branch requires a branch name. Eg. fix/toolfix3.2') #haven't dealt with this logic. Ignore for now

    args = parser.parse_args()
    
    if (args.uninstall and not args.path):
        parser.error("-p/--path is required when using -u/--uninstall") 

    elif (args.install and not args.uninstall):
        logging.info('Starting install')
        installProc(targetDir)
        logging.info(f"Running: yarn via tauri dev")
        subprocess.run(["yarn", "run", "tauri", "dev", '--verbose'], cwd=targetDir, check=True) #Once the user closes the application they also have to close the terminal which solves the issue of paths and shit
    elif (args.uninstall and not args.install and args.path):
        if (os.path.isdir(args.path) and os.path.exists(os.path.join(args.path, 'install-update-media', 'start-ddt.sh'))): #once the folder is called media manager this will need to be updated
            uninstallProc(args.path)
        else:
            parser.error('You did not enter a valid DDT path') 
    else:
        parser.error('You did not enter a valid command')

except Exception as e:
    print (f"Error: {e}")
    sys.exit(1)

finally:
    print ('Exiting program...')