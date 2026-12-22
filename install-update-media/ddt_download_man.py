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

# TODO:
#Critical
# - Reinstallation is currently impossible after a successful installation
# - Existing rust installation prevents installation
# - No check to evaluate if corepack was already installed
# - Evaluate how to put the rust source folder into the terminal PATH
# - The current program doesnt ACTUALLY establish if the OS is kali.
# - Rust isnt version controlled - This will be integrated with Brians script

#Minor
# - Uninstallation can stop halfway through
# - Installer could verify that the target directory is actually the DDT directory a little better
# - No rollback functionality
# - APT Autoremove may also remove legitimate dependancies
# - The installer depends on the current working directory
# - Hardcoded assumptions, such as ~/Desktop, paths that arent quoted
# - Verify symlink ownership before deleting /usr/share/ddt.


#Minor Minor
# - Add rollback functionality for failed or interrupted installations.
# - Add network timeouts and HTTP error handling for Rustup downloads.
# - Add a configurable installation directory (--install-dir).
# - Currently, an existing /var/lib/ddt directory prevents installation, even if it is empty or contains a valid previous installation.

# - Make sure i use correctly
#       - os.path.exists()
#       - os.path.isdir()
#       - os.path.isfile()
#       - os.path.islink()

#TODO: Need to also change it so that rust checks the compiler and not just rustc

#NOTE: If I MOVE the python script to the DDT directory itself once its started i get MUCH better path tracking and means that i can uninstall much easier

#These provide the javascript and rust code thats needed for the application, not the
#System-level C libraries, header files and compilers
pkgVersions = [
    'libgtk-3-dev', #NOTE:this gets called libgtk-3-dev:amd64 in the manifest (which is dumb as rocks), gotta deal with it
    'libsoup-3.0-dev', #NOTE: also gets called that with libsoup-3.0-dev:amd64
    'libwebkit2gtk-4.1-dev', #NOTE: this stays the same, #the application uses nodejs pretty extensively #this also stays the same
    'pkgconf',#needed for ssl and libraries for cryptographic stuff used by some tools NOTE: This gets called pkgconf:amd64
    'libssl-dev', 
]

#'nodejs' taken nodejs out of the apt installed packages, instead using mise
#'npm' is now managed by mise 

#global & const variables
RUST_URL = "https://sh.rustup.rs"
MISE_URL = "https://mise.run"
#GIT_REPO = 'https://github.com/Hardhat-Enterprises/Deakin-Detonator-Toolkit' 
GIT_REPO = 'https://github.com/Hardhat-Enterprises/Deakin-Detonator-Toolkit'
#ideally, you shouldn't have to switch anything here, might add in repo switching functionality

homeDir = os.path.expanduser("~")
 #Kinda dumb having this here, but remain it shall


def runStep (cmd, stepName="None"):
    logging.info(f"Running: {stepName}")
    try:
        subprocess.run(cmd, check=True)
    except subprocess.CalledProcessError:
        logging.critical(f"Failed at {stepName}")
        raise
# TODO:
# - should add a timeout
# - handling missing executables 
# - Timeout handling

def usrInput(message):
    while True:
        usrInput = input(message)
        if (usrInput == 'y'):
            return True
                   
        elif (usrInput == "n"):
            return False
        else:
            logging.warning('Invalid entry. Must be (y/n)...')


# def rustConfiguration():
#     if shutil.which("rustc"):
#         logging.info('previous installation of rust found...')
#         rustVers = subprocess.run(['rustc', '-vV'], capture_output=True, text=True, check=True).stdout #this is not using runstep as it needs to grab something out of it
#         key, vers = rustVers.split(":", 1) #this grabs it out
#         vers = vers.strip()
#         #this needs reworking to make sure it actually finds the version properly. Not needed currently #IGNORE

#         logging.critical('This feature is not implemented yet')
#         raise NotImplementedError ('This feature is not implemented yet')
#         #need to implement script according to the centralised environment management system. Not ready until that is completed
        
#     #installing rust process
#     if shutil.which('rustc') is None:
#         logging.info('Installing rust with rustup...')

#         #add network timeout
#         #handle http errors

#         with urllib.request.urlopen(RUST_URL) as response: #rustCmd="curl --proto '=https' --tlsv1.2 https://sh.rustup.rs -sSf |
#             script = response.read()
#         subprocess.run(["sh", "-s", "--", "-y", "--profile", "minimal"], input=script, check=True) #sh -s -- -y --profile minimal" 
#         #i will have to pin to the same rust version that brian uses in his modification
        
#         #This is a little brittle and doesn't consider if the rust was installed under a different user, cargo_home has been customised,
#         #The rust installation is managed outside the standard home directory
#         os.environ["PATH"] = f"{os.path.join(homeDir, '.cargo', 'bin')}:{os.environ['PATH']}" #.cargo/env is the shell helper script. This makes the path the first
        
#         if shutil.which("rustc") is None:
#             logging.critical('Rust installation failed exiting...')
#             raise RuntimeError ('Rust compiler not found. Likely due to rustup error...')
        
#         logging.info(f'Verified rustc at: {shutil.which("rustc")}. Rust successfully installed')



def miseConfiguration():
    if shutil.which("mise"):
        logging.info('previous installation of mise found...')
        #need to migrate for mise
        #rustVers = subprocess.run(['rustc', '-vV'], capture_output=True, text=True, check=True).stdout #this is not using runstep as it needs to grab something out of it
        #key, vers = rustVers.split(":", 1) #this grabs it out
        #vers = vers.strip()
        #this needs reworking to make sure it actually finds the version properly. Not needed currently #IGNORE

        logging.critical('This feature is not implemented yet')
        raise NotImplementedError ('This feature is not implemented yet')
        #need to implement script according to the centralised environment management system. Not ready until that is completed
        
    #installing rust process
    if shutil.which('mise') is None:
        logging.info('Installing mise with with the mise installer')
        
        #add network timeout
        #handle http errors

        #This is for MISE
        #MISE requires that it isn't authored by a python 3.12 terminal
        miseReq = urllib.request.Request("https://mise.run", headers={'User-Agent': 'curl/8.0'})
        logging.info(r"URL Requested as User-Agent 'curl/8.0', due to automated blocking rules at mise.run...")
        with urllib.request.urlopen(miseReq) as miseResponse:
            miseScript = miseResponse.read()
        subprocess.run(['sh'], input=miseScript, check=True)


        #This updates the path for the current terminal
        os.environ["PATH"] = f"{os.path.join(homeDir, '.local', 'bin')}:{os.environ['PATH']}" #.cargo/env is the shell helper script. This makes the path the first
        os.environ["PATH"] = f"{os.path.join(homeDir, '.local', 'share', 'mise', 'shims')}:{os.environ['PATH']}" #adding the shims for anything mise installs
        
        
        if shutil.which("mise") is None:
            logging.critical('Mise installation failed exiting...')
            raise RuntimeError ('Mise not found...')
        
        logging.info(f'Verified mise at: {shutil.which("mise")}. Mise successfully installed')

#TODO: Make the installation process more graceful when handling previous installations.

#main install process that is run with the flag
def installProc(targetDir):
    runStep(["sudo", "-v"], "Ensuring priveledges for install period...")
    runStep(["sudo", "apt-get", "update", "-y"], "Checking apt for updates to source list...")
    runStep(["sudo", "apt-get", "install", "git", "-y"], "Installing Git...") #This is not included in the manifest
    
    #installing the repository.
    manifestPath = os.path.join(os.sep, "var", "lib", "ddt")
    if os.path.isdir(manifestPath):
        logging.critical('There is already a manifest in the location. This means that the application has already been installed') #This cou
        raise FileExistsError ('Manifest folder located at the /var/lib/ddt: SHOULD NOT BE PRESENT')
    else:
        #os.makedirs(manifestPath, exist_ok=True) #need to raise this to a higher level of permission
        runStep(['sudo', 'mkdir', '-p', manifestPath], "Creating a folder for the manifest...")    
    
    if os.path.isdir(targetDir):
        logging.warning("previous installation folder of DDT detected")

        input = usrInput('Do you want to reinstall (y/n). This will delete your current directory...')
        if (input == True):
            shutil.rmtree(targetDir)
            #runStep(["git", "clone", GIT_REPO, targetDir], "Cloning the repository from the GitHub...")
            runStep(["git", "clone", '-b', 'modification/updated_installer', GIT_REPO, targetDir], "Cloning the repository from the GitHub...")

        elif (input == False):
            logging.info('Exiting installation process...')
            sys.exit(0)
    else:
        #runStep(["git", "clone", GIT_REPO, targetDir], "Cloning the repository from the GitHub...") #and also targets it INTO the directory
        runStep(["git", "clone", '-b', 'modification/updated_installer', GIT_REPO, targetDir], "Cloning the repository from the GitHub...")

    #creating the manifest
    beforeAptCache=subprocess.run(["dpkg-query", "-W", "-f=${binary:Package}\n"], capture_output=True, text=True, check=True)
    installBSet = set(beforeAptCache.stdout.splitlines())
    
    #installing apt packages
    for pkg in pkgVersions:
        runStep(["sudo", "apt-get", "install", "-y", pkg], f"installing {pkg}")

    #manifest creation and comparison against previously found packages
    installManAfter=subprocess.run(["dpkg-query", "-W", "-f=${binary:Package}\n"], capture_output=True, text=True, check=True).stdout
    installASet = set(installManAfter.splitlines())
    
    installedByDDT = list(installASet - installBSet)

    #this configures rust
    # rustConfiguration()
    #installedByDDT.append('rustc') #need to specify version, and also make sure that when a user installs the updated rust it isn't counted as part of the manifest
    #No longer needed due to the management of rust through mise

    miseConfiguration()
    installedByDDT.append('mise')

    subprocess.run(['mise', 'install'], cwd=targetDir, check=True)
    #runStep(['mise', 'install'])
    installedByDDT.append('')

    
    #pulled this from the rust and mise config
    sourcePathDir = os.path.join(targetDir, 'install-update-media')
    sourcePath = os.path.join(sourcePathDir, 'update_path.sh')
    runStep(['sudo', 'chmod', '+x', sourcePath], "Adding executable permissions to the path updater")
    subprocess.run(['./update_path.sh'], cwd = sourcePathDir, check=True) #This is needed as it allows for the installer to set the path. It's kind of uggers but it
    #this updates both Mise and Rust

    # logging.info('Enabling corepack using mise')
    # subprocess.run(['mise', 'exec', '--', 'corepack', 'enable'], cwd = targetDir, check=True)
    #This uses this because mise SUCKS


    # runStep(['corepack', 'enable'], 'running corepack enable') #enables corepack for yarn to do its magic. This is related to nodejs
    # installedByDDT.append('corepack')
    #Demoted form sudo to user 

    try:
        logging.info(f"Running: yarn install via --immutable") #runStep(["yarn", "install", "--immutable"], "installing yarn") #the yarn.lock is in the target directory
        subprocess.run(['yarn', 'install', '--immutable'], cwd = targetDir, check=True)
        #not appending as not removing
        #this needs to use subprocess due to the fact that i want to specify the directory where the yarn.lock file is although this may need to run inside the thing.
    
    except subprocess.CalledProcessError:
        logging.critical(f"Failed at yarn install --immutable") #need to establish what package is actually containing corepack and yarn. Not the current focus of this installer
        raise
    #This also might have to check to cargo.toml files. Not 100 percent sure

    #storPath = os.path.join(os.sep, "usr", "share", "ddt")
    logging.info('Copying exploit files to /usr/share/ddt')
    logging.debug('Creating a symlink between the two folders')
    #this is in place to replace copying the exploits file to the usr/share/ddt folder
    runStep(['sudo', 'ln', '-sn', os.path.join(targetDir, 'src-tauri', 'exploits'), '/usr/share/ddt'], 'Copying the files from DDT to /usr/share/ddt') #this HAS to be used to elevate permissions

    #--> I will set hellhounds on the person that decided that the entire application referencing a root folder with elevated permissions from a user application as the location for critical
    #--> Files was a good idea. Over time this has been incorperated into everything within the tool and i hate you! For anyone looking at how to fix that...
    #--> good luck

    #publishing the manifest to the desired location
    runStep(['sudo', 'touch', '/var/lib/ddt/installManifest.json'], 'Creating the manifest file in /var/lib/installManifest.json...')
    
    #with open ('/var/lib/ddt/installManifest.json', 'w', encoding='utf-8') as manifest: #GODDAMNIT I HAVE TO ELEVATE THIS BUT THIS WILL CAUSE GREAT SUFFERING
        #json.dumps(installedByDDT, manifest, indent=4)

    #writes the manifest to the file
    manifestData = json.dumps(installedByDDT, indent=4)
    try:
        subprocess.run(['sudo', 'tee', '/var/lib/ddt/installManifest.json'], input=manifestData, text=True, stdout=subprocess.DEVNULL, check=True) #so much less elegante >:(

    except subprocess.CalledProcessError:
        logging.critical('The manifest write failed due to an unknown error...')
        raise
    
    startPath = os.path.join(targetDir, 'install-update-media', 'start-ddt.sh')
    runStep(['sudo', 'chmod', '+x', startPath], "Adding executable permissions to the start process")
    
    config = configparser.ConfigParser()
    config.optionxform = str #this ensures that config parser does no convert all the keys to lowercase
    config["Desktop Entry"] = {
        "Type" : "Application",
        "Name" : "DDT",
        "Exec" : startPath, #This could break if there WAS a space. However there isnt. Will need to be improved beforehand tho
        "Icon" : os.path.join(targetDir, 'logo-dark.png'), #this is a horrible location so eventually id want to change it
        "Path" : targetDir, #this is where it actually executes
        "Terminal" : 'false', #unsure if "utility" really classifies it but nevertheless
        "Categories" : 'Utility'
    }

    launcherPath = os.path.join(homeDir, 'Desktop', 'DDT.desktop') #Desktop is garunteed because the user is executing thescript 
    with open(launcherPath, 'w') as launcher: #Desktop MAY not exist. However, kinda not a BIG issue for now
        config.write(launcher, space_around_delimiters=False)
    
    runStep(['sudo', 'chmod', '+x', launcherPath ], "Adding executable permissions to the launcher")
    logging.info('The installer process completed successfully. Please restart the terminal to use rustc and cargo')
    
    #terminal shortcut using ddt, create a symlink in ~/.local/bin/ddt pointing to start-ddt.sh:

def uninstallProc(deleteDirTarg):
    runStep(['sudo', '-v'], 'Elevanting the permissions for the uninstall terminal') #this elevates permissions for the underlying bash script

    #Opening everything to do with the manifest
    manifestFolderPath = os.path.join(os.sep, "var", "lib", "ddt")
    manifestPath = os.path.join(manifestFolderPath, 'installManifest.json')
    if not os.path.exists(manifestPath):
        logging.critical('There is no manifest file to uninstall. Therefore the script is unable to read what to install')
        raise FileNotFoundError 
    logging.info(f'Manifest file found at {manifestPath}...')
    
    with open ('/var/lib/ddt/installManifest.json', 'r', encoding='utf-8') as manifest: #may have to raise perms
        installedByDDT = json.load(manifest)
    installedSet = {each.partition(":")[0] for each in installedByDDT}

    removalDict = { #I COULD make it scan the entire thing. But i LIKE only specifying one because im painful
        'rustc' : False,
        'corepack' : False
    }

    #logic for checking rust. Might need to add files as the installer is in a terminal with no proper path. But when closed should work
    if shutil.which('rustc'):
        if ('rustc' in installedSet):
            removalDict["rustc"] = True
        else:
            logging.info('Rust detected, but not part of the manifest...')
    elif shutil.which('rustc') is None:
        logging.info('Rust not detected on the machine...')



    #logic for checking corepack
    if shutil.which('corepack'):
        if ('corepack' in installedSet):
            removalDict['corepack'] = True
        else:
            logging.info('corepack detected, but was not part of the manifest')
    
    elif shutil.which('corepack') is None:
        logging.warning('Corepack not detected on the machine...')        
        #I'm also not going to remove the corepack cache at ~/.cache/node/corepack
        #or the yarn cache/config at ~/.yarn #However i have listed them if a brave soul does (,,>﹏<,,)

    for pkg in pkgVersions:
        removalDict[pkg] = False
        if (pkg in installedSet):
            removalDict[pkg] = True
        else:
            continue

    #might add gui tickbox functionality here because its COOL
    print('The following libraries will be removed as part of the installation')
    i = 1 
    for key, value in removalDict.items():
        match value:
            case True:
                print(f'{i}. {key} will be removed')
                i+=1
            
            case False:
                continue
    
    input = usrInput('Are you happy with the above packages being removed (y/n): ')
    
    if (input == True):
        #removing rust
        logging.info('User selected yes...')
        if (removalDict['rustc'] == True):
            if shutil.which('rustup'):
                runStep(['rustup', 'self', 'uninstall', '-y'], 'Deleting the rust installation...')
                removalDict['rustc'] = False
            else:
                raise LookupError ('Could not find the rustup shutil, making the uninstall fail...')

        #removing corepack
        if (removalDict['corepack'] == True):
            runStep(['sudo', 'corepack', 'disable'], 'Corepack installation detected. Deleting...')
            removalDict ['corepack'] = False

        #for all in the dictionary
        for key, value in removalDict.items(): #this is kinda ulgy but i really can't be bothered on a bit of a deadline
            match value:
                case True:
                    if (key != "corepack"):
                        runStep(["sudo", "apt-get", "purge", "--auto-remove", "-y", key], f"Uninstalling {key}...")
                    else: 
                        logging.warning('Corepack made it to a part of the program it shouldnt have')
                case False:
                    continue

    #if the user says no
    elif (input == False):
        logging.info('Exiting process')
        sys.exit(0)


    symLinkPath = os.path.join(os.sep, "usr", "share", "ddt")
    if os.path.islink(symLinkPath):
        runStep(['sudo', 'unlink', symLinkPath], 'Removing the simlink from the USR') #this HAS to be used to elevate permissions
        #os.unlink(symLinkPath) Factored out because it doesn't have elavated perms
    
    
    if os.path.isdir(deleteDirTarg):
        shutil.rmtree(deleteDirTarg)
    #This is checked by the actual script before running the uninstall process so its kinda just boilerplate

    if os.path.exists(manifestFolderPath):
        runStep(['sudo', 'rm', '-rf', manifestFolderPath], 'Removing the manifest folder...')
    #at this point we have also already established that the manifest exists

    installerPath = os.path.join(homeDir, 'Desktop', 'DDT.desktop')
    if os.path.exists(installerPath):
        os.remove(installerPath)
        logging.info('Removed the installer on the desktop')
    else:
        logging.warning('The installer was not detected')

    logging.info('Uninstallation script complete. Thank you for using the application')


def branchChangeProc(newBranch): #future expandability
    print('Not Expanded')


try:  
    if os.geteuid() == 0:
        raise ValueError("Script should not be run as root!")
    
    if platform.system() != "Linux":
        raise ValueError("Script only supports Kali Linux") #Still haven't double checked about the kali detection. Should be checking in the /etc/os-releases and the python platform module
    #need to actually make sure its on Kali (not just linux)
    
    #Grab the working directory
    workingDir = os.getcwd()
    targetDir = os.path.join(workingDir, "Deakin-Detonator-Toolkit")
    loggingPath = os.path.join(homeDir, "ddt-logs")
    
    loggingExistsBool = os.path.exists(loggingPath) #just a quick check to add to the debug later

    os.makedirs(loggingPath, exist_ok=True)
    logFile = os.path.join(loggingPath, "installation.log")
    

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
    parser.add_argument("-i", "--install", action="store_true") #make this a little more refined as it kinda doesnt work for the user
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
        logging.info(f"Running: yarn via tauri dev") #runStep(["yarn", "install", "--immutable"], "installing yarn") #the yarn.lock is in the target directory
        subprocess.run(["yarn", "run", "tauri", "dev"], cwd = targetDir, check=True) #Once the user closes the application they also have to close the terminal which
        #solves the issue of paths and shit
    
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